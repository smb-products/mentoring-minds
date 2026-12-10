import { randomInt } from 'node:crypto';

/**
 * The sign-ins Vienne hands out (src/server/accounts.ts). Passwords are three short words and two digits, so a child can
 * read and type one ("sunny-otter-kite-42"): over 11 million of them, and 5 wrong tries lock the account for 15 minutes.
 */
const LOOKS = 'sunny happy brave clever bright swift gentle jolly lucky merry mighty noble proud quick quiet shiny silly super sweet tiny warm witty zippy bouncy breezy bubbly cosmic crispy dandy fancy fluffy friendly funny golden grand kind lively magic minty neat'.split(' ');
const ANIMALS = 'otter panda tiger koala bunny puppy kitten dolphin turtle parrot penguin robin beaver bison camel cheetah corgi dragon duck eagle falcon finch fox gecko giraffe hippo koi lemur lion llama lynx moose owl pony puffin quail raven seal sloth whale'.split(' ');
const THINGS = 'kite star moon comet rocket river apple mango lemon peach berry cookie waffle muffin taco pizza noodle pretzel drum piano guitar trumpet bell balloon marble puzzle crayon pencil button ribbon pocket castle bridge garden island forest meadow canyon pebble shell feather leaf acorn clover daisy tulip rainbow snowflake thunder breeze sunrise lantern compass anchor wagon bicycle skate soccer tennis hockey jersey sneaker mitten scarf hat'.split(' ');

const pick = (words: string[]) => words[randomInt(words.length)];
export const makePassword = () => `${pick(LOOKS)}-${pick(ANIMALS)}-${pick(THINGS)}-${randomInt(10, 100)}`;

/** "Ana Mendoza" → "ana.mendoza". */
export function usernameFrom(name: string) {
  const parts = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().split(/[\s-]+/).filter(Boolean);
  const base = (parts.length > 1 ? `${parts[0]}.${parts[parts.length - 1]}` : (parts[0] ?? '')).slice(0, 26);
  return base.length >= 3 ? base : `${base || 'student'}.mm`;
}
