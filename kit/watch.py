#!/usr/bin/env python3
"""kit/watch.py: one pass of the guard's alerts. Reads plan state and lane state files, not screen text.

  watch.py --lanes    a lane idle WATCH_IDLE_MIN (5) with ready work → OSA
  watch.py --seats    a lead, ops or osa seat with an unread message that asks for something (not FYI), the oldest
                      WATCH_WAKE_MIN (1) old → type "New message from …: run kit/msg.py inbox <seat>" into it,
                      once per newest message, only while the seat is idle with an empty input box
                      a held PR green and waiting WATCH_HELD_MIN (10) → a message to the lead who merges it: a
                      lead's `owner:<seat>` label, else OPS_REVIEWER (axis) for an ops seat's PR (it can't
                      merge its own), else the feature's `held` in plan/features.json, else HELD_OWNER (zero).
                      Drafts are skipped (not ready yet), and so are PRs already in the merge queue.
                      a seat with an unsent prompt for WATCH_UNSENT_MIN (5), or no transcript write for
                      WATCH_STALE_MIN (30) with unread inbox (FYI messages don't count) → OSA (osa's own → ops).
                      A seat idle at its prompt isn't frozen: the wake above handles it, and it's reported only
                      if it's still idle with that inbox WATCH_STALE_MIN after the wake. Frozen means it has
                      looked busy (working, a question, a draft) for WATCH_STALE_MIN too, not just that its
                      transcript is old: one that was idle all day starts work with a day-old transcript.
                      Time the host spent asleep doesn't count: a gap over WATCH_SLEPT_MIN (10) between two
                      passes means it slept, and these timers start again from the wake.

Each alert fires once per episode (state in .git/avel/watch.json). Seat checks need the seats' tmux
sessions on this machine, so the guard on a MIOSA workspace skips them; on the laptop run
`kit/seat.sh watch`. Alerts are messages; the wake above is the only thing typed into a seat.
"""
import calendar, json, os, re, sys, time
from pathlib import Path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import avel_dir, load_env, read_json, root, sh, words, write_json
import msg, plan

ENV = load_env()
P = ENV.get("PROJECT", "project")
MEMO = avel_dir() / "watch.json"


def minutes(key, default):
    return float(ENV.get(key, default)) * 60


def once(memo, key, to, text):
    if key not in memo["sent"]:
        memo["sent"][key] = int(time.time())
        msg.send(to, text, "guard")
        return True
    return False


def lanes(memo):
    build, check = plan.ready_counts()
    for agent in words(ENV.get("BUILDERS", "")) + words(ENV.get("CHECKERS", "")):
        ready = check if agent in words(ENV.get("CHECKERS", "")) else build
        s = read_json(avel_dir() / "lanes" / f"{agent}.json", {})
        if s.get("state") == "idle" and ready and time.time() - s.get("since", 0) >= minutes("WATCH_IDLE_MIN", 5):
            idle = int((time.time() - s["since"]) // 60)
            once(memo, f"idle:{agent}:{s['since']}", "osa",
                 f"{agent}: idle {idle} min with {ready} ready. Not woken, or can't claim (touches, drain, LANES_ON).")


def tmux(*args):
    code, out = sh(["tmux", *args])
    return out if code == 0 else None


def has_seat(seat):
    return tmux("has-session", "-t", f"={P}-{seat}") is not None


def unsent(seat):
    """Text typed into the seat's input box and not sent (Claude Code dims its own suggestions)."""
    out = tmux("capture-pane", "-e", "-p", "-t", f"{P}-{seat}") or ""
    if MENU.search("\n".join(out.splitlines()[-15:])):
        return ""  # a menu is open: its ❯ marks the highlighted choice, not typed text
    lines = [l for l in out.splitlines() if "❯" in l]
    if not lines:
        return ""
    after = lines[-1].split("❯", 1)[1].replace(" ", " ").lstrip()
    if after.startswith("\x1b[2m"):
        return ""
    return re.sub(r"\x1b\[[0-9;]*m", "", after).strip()


def transcript_age(seat):
    """Seconds since the seat's Claude session last wrote its transcript, or None."""
    pid = (tmux("list-panes", "-t", f"{P}-{seat}", "-F", "#{pane_pid}") or "").split()
    if not pid:
        return None
    info = read_json(Path.home() / ".claude" / "sessions" / f"{pid[0]}.json", {})
    if not info.get("sessionId"):
        return None
    slug = re.sub(r"[^A-Za-z0-9]", "-", info.get("cwd") or str(root()))
    f = Path.home() / ".claude" / "projects" / slug / f"{info['sessionId']}.jsonl"
    return time.time() - f.stat().st_mtime if f.exists() else None


FYI = re.compile(r"^\s*(\w+:\s*)?fyi\b", re.I)  # "FYI …" or "atlas: FYI …": nothing to do, so not a backlog


def waiting(seat, all_msgs):
    """Unread messages that ask for something, oldest first. FYIs never wake a seat or make it look frozen."""
    seen = set(read_json(avel_dir() / "msg-cursor.json", {}).get(seat, []))
    return [m for m in all_msgs if msg.for_agent(m, seat) and m["id"] not in seen and m["from"] != seat
            and not FYI.match(m.get("text") or "")]


def unread(seat, all_msgs):
    return len(waiting(seat, all_msgs))


# Working, a permission prompt Enter would answer, or a menu (/remote-control, /model, …) whose cursor is also ❯
BUSY = re.compile(r"esc to interrupt|Do you want to|Enter to select", re.I)
MENU = re.compile(r"Enter to select", re.I)


def idle_box(seat):
    """The seat shows its input box, empty, and isn't working or asking a question."""
    out = tmux("capture-pane", "-p", "-t", f"{P}-{seat}")
    if out is None or "❯" not in out:
        return False
    return not BUSY.search("\n".join(out.splitlines()[-15:])) and not unsent(seat)


def age_s(m):
    try:
        return time.time() - time.mktime(time.strptime(m["at"][:19], "%Y-%m-%dT%H:%M:%S"))
    except (KeyError, ValueError):
        return 0


WAKE_TEXT = "New message from "


def wake(memo, seat, all_msgs):
    """Type one line into a lead, ops or osa seat that has work in its inbox, as the guard does for idle lanes.
    Typing never lands on someone's draft: idle_box() needs an empty input box (a dimmed suggestion is empty)."""
    if unsent(seat).startswith(WAKE_TEXT):  # our line is in the box but its Enter didn't register: press it again
        tmux("send-keys", "-t", f"{P}-{seat}", "Enter")
        return
    todo = waiting(seat, all_msgs)
    if not todo or age_s(todo[0]) < minutes("WATCH_WAKE_MIN", 1):
        return
    key = f"wake:{seat}:{todo[-1]['id']}"
    if key in memo["sent"] or not idle_box(seat):
        return  # already woken for these, or busy: try again next pass
    senders = ", ".join(dict.fromkeys("OSA" if m["from"] == "osa" else m["from"] for m in todo))
    tmux("send-keys", "-t", f"{P}-{seat}", "-l", f"{WAKE_TEXT}{senders}: run kit/msg.py inbox {seat} and act on it.")
    time.sleep(float(ENV.get("WATCH_ENTER_DELAY_S", "1")))  # an Enter sent with the text can be lost while it pastes
    tmux("send-keys", "-t", f"{P}-{seat}", "Enter")
    memo["sent"][key] = int(time.time())


def awake_s(memo):
    """Seconds since the host last woke from sleep (main() notes it), or forever if it hasn't slept. A laptop
    that slept 21 hours left every transcript 21 hours old: that's sleep, not a frozen seat (2026-12-14)."""
    since = memo.get("awake_since")
    return time.time() - since if since else float("inf")


def note_pass(memo):
    """Once per guard pass. Passes are about a minute apart, so a longer gap means the host slept."""
    now, last = time.time(), memo.get("pass")
    if last and now - last > minutes("WATCH_SLEPT_MIN", 10):
        memo["awake_since"] = now
    memo["pass"] = now


def seats(memo):
    up = awake_s(memo)
    names = words(ENV.get("LEADS", "")) + words(ENV.get("OPS", "")) + ["osa"]
    here = [s for s in names if has_seat(s)]
    if not here:
        return
    all_msgs = msg.read_all()
    for seat in here:
        wake(memo, seat, all_msgs)
        to = "ops" if seat == "osa" else "osa"
        text = unsent(seat)
        first = memo["unsent"].get(seat)
        if text and first and first["text"] == text:
            if min(time.time() - first["at"], up) >= minutes("WATCH_UNSENT_MIN", 5):
                once(memo, f"unsent:{seat}:{first['at']}", to,
                     f"{seat}: a prompt has sat unsent in its seat for {int((time.time() - first['at']) // 60)} min: "
                     f"\"{text[:80]}\". Press Enter there, or clear it.")
        elif text:
            memo["unsent"][seat] = {"text": text, "at": int(time.time())}
        else:
            memo["unsent"].pop(seat, None)
        idle = idle_box(seat)
        busy = memo.setdefault("busy", {})
        if idle:
            busy.pop(seat, None)
        else:
            busy.setdefault(seat, int(time.time()))
        age, todo = transcript_age(seat), waiting(seat, all_msgs)
        age = None if age is None else min(age, up)
        stale = minutes("WATCH_STALE_MIN", 30)
        if age is None or age < stale or not todo:
            continue
        if not idle:
            # Frozen is busy and silent. A seat idle all day with only FYIs has an old transcript, and the
            # pass that sees it start work must not call it frozen (osa, 2026-12-15: "1407 min").
            if min(time.time() - busy[seat], up) < stale:
                continue
            once(memo, f"stale:{seat}:{int(time.time() - age)}", to,
                 f"{seat}: no transcript write for {int(age // 60)} min with {len(todo)} unread messages. Seat may be "
                 "frozen: restart it and re-brief from its inbox.")
            continue
        woke = memo["sent"].get(f"wake:{seat}:{todo[-1]['id']}")  # idle, not frozen: wake() typed into it
        if woke and min(time.time() - woke, up) >= stale:
            once(memo, f"woken:{seat}:{woke}", to,
                 f"{seat}: idle at its prompt with {len(todo)} unread messages, {int((time.time() - woke) // 60)} min "
                 "after the guard woke it. Look at its pane.")
    held(memo)


QUEUE_Q = ('query($owner:String!,$name:String!){repository(owner:$owner,name:$name)'
           '{mergeQueue(branch:"main"){entries(first:100){nodes{pullRequest{number}}}}}}')


def queued():
    """PR numbers in the merge queue. They wait on the queue's CI, not a lead, and `gh pr list` can't show it
    (autoMergeRequest stays null for a queued PR)."""
    code, out = sh(["gh", "api", "graphql", "-F", "owner={owner}", "-F", "name={repo}", "-f", f"query={QUEUE_Q}"])
    try:
        nodes = json.loads(out)["data"]["repository"]["mergeQueue"]["entries"]["nodes"]
        return {n["pullRequest"]["number"] for n in nodes if n.get("pullRequest")}
    except (ValueError, KeyError, TypeError):
        return set()


def held(memo):
    code, out = sh(["gh", "pr", "list", "--state", "open", "--limit", "100",
                    "--json", "number,headRefName,headRefOid,statusCheckRollup,autoMergeRequest,isDraft,labels,mergeable"])
    if code:
        return
    in_queue, drops = queued(), plan.queue_drops()
    default = ENV.get("HELD_OWNER", "zero")
    leads, ops = words(ENV.get("LEADS", "")), words(ENV.get("OPS", ""))
    held_by = {f"f/{f['id']}": f.get("held") for f in plan.features() if f.get("held")}
    for p in json.loads(out or "[]"):
        # A lead that claimed it (`owner:<lead>`) first. An ops seat's label marks its own PR, which it can't
        # merge, so that goes to OPS_REVIEWER. Then the lead the plan names (`held`, also on f/<id>-r<n> after
        # a reopen), then HELD_OWNER.
        claimed = [l["name"].split(":", 1)[1] for l in p.get("labels") or [] if l.get("name", "").startswith("owner:")]
        lead = next((c for c in claimed if c in leads), None)
        by_ops = ENV.get("OPS_REVIEWER", "axis") if any(c in ops for c in claimed) else None
        owner = lead or by_ops or held_by.get(re.sub(r"-r\d+$", "", p["headRefName"])) or default
        checks = p.get("statusCheckRollup") or []
        if p.get("autoMergeRequest") or p["number"] in in_queue or p.get("isDraft") or not checks:
            continue
        if p.get("mergeable") == "CONFLICTING":  # its green checks are stale: it waits on its author's merge of main
            continue
        if any((c.get("conclusion") or c.get("state") or "").upper() not in ("SUCCESS", "NEUTRAL", "SKIPPED") for c in checks):
            continue
        done = [c.get("completedAt") for c in checks if c.get("completedAt")]
        try:
            green = max(calendar.timegm(time.strptime(d[:19], "%Y-%m-%dT%H:%M:%S")) for d in done)
        except ValueError:
            continue
        if time.time() - green < minutes("WATCH_HELD_MIN", 10):
            continue
        when = (drops.get(p["number"]) or ("",))[0]
        if when and calendar.timegm(time.strptime(when[:19], "%Y-%m-%dT%H:%M:%S")) >= green:
            continue  # the queue dropped it after these checks passed: refresh reports that, it isn't waiting on a lead
        mins = int((time.time() - green) // 60)
        line = f"PR #{p['number']} ({p['headRefName']}) is green and has waited {mins} min for you to merge it."
        once(memo, f"held:{p['number']}:{p['headRefOid']}", owner, line)  # wake() types it into the seat next pass


def main(a):
    memo = read_json(MEMO, {})
    memo.setdefault("sent", {})
    memo.setdefault("unsent", {})
    note_pass(memo)
    if "--lanes" in a:
        lanes(memo)
    if "--seats" in a:
        seats(memo)
    cutoff = time.time() - 7 * 86400
    memo["sent"] = {k: v for k, v in memo["sent"].items() if v > cutoff}
    write_json(MEMO, memo)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
