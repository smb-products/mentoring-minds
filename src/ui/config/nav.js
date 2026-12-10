import { BookOpen, BookOpenCheck, CalendarCheck, CalendarDays, ClipboardCheck, House, LibraryBig, MessagesSquare, Settings, Sprout, Star, Sun, UsersRound } from 'lucide-react';

/**
 * Navigation per role. `href` = real Next.js route. `badge` names a count from useNavBadges(). `color` fills the
 * sidebar's icon tile (docs/DESIGN.md → Kids look); white icons on it keep 3:1 or better.
 *   app/(admin)/admin/<page>/page.jsx   app/(parent)/parent/<page>/page.jsx
 */
export const NAV = {
  admin: {
    home: '/admin/today',
    items: [
      { key: 'today', label: 'Today', href: '/admin/today', icon: Sun, color: '#b26b00' },
      { key: 'schedule', label: 'Schedule', href: '/admin/schedule', icon: CalendarDays, color: '#d9480f', badge: 'requests' },
      { key: 'families', label: 'Families', href: '/admin/families', icon: UsersRound, color: '#1f5eff' },
      { key: 'content', label: 'Content', href: '/admin/content', icon: LibraryBig, color: '#0a8f4d' },
      { key: 'assignments', label: 'Work', href: '/admin/assignments', icon: ClipboardCheck, color: '#7a3fe0', badge: 'toGrade', title: 'Assignments' },
      { key: 'messages', label: 'Messages', href: '/admin/messages', icon: MessagesSquare, color: '#d6336c', badge: 'unread' },
    ],
    footer: [{ key: 'settings', label: 'Settings', href: '/admin/settings', icon: Settings, color: '#51607f' }],
    phoneTabs: ['today', 'schedule', 'families', 'messages'],
  },
  parent: {
    home: '/parent/home',
    items: [
      { key: 'home', label: 'Home', href: '/parent/home', icon: House, color: '#1f5eff' },
      { key: 'sessions', label: 'Sessions', href: '/parent/sessions', icon: CalendarCheck, color: '#d9480f' },
      { key: 'learning', label: 'Learning', href: '/parent/learning', icon: BookOpen, color: '#0a8f4d', badge: 'todo' },
      { key: 'progress', label: 'Progress', href: '/parent/progress', icon: Sprout, color: '#7a3fe0' },
      { key: 'messages', label: 'Messages', href: '/parent/messages', icon: MessagesSquare, color: '#d6336c', badge: 'unread' },
    ],
    footer: [],
    phoneTabs: ['home', 'sessions', 'learning', 'progress', 'messages'],
  },
  student: {
    home: '/student/home',
    items: [
      { key: 'home', label: 'Home', href: '/student/home', icon: House, color: '#1f5eff' },
      { key: 'learning', label: 'Homework', href: '/student/learning', icon: BookOpenCheck, color: '#d9480f', badge: 'todo' },
      { key: 'book', label: 'My book', href: '/student/book', icon: BookOpen, color: '#0a8f4d' },
      { key: 'stars', label: 'My stars', href: '/student/stars', icon: Star, color: '#7a3fe0' },
    ],
    footer: [],
    phoneTabs: ['home', 'learning', 'book', 'stars'],
  },
};

export const allNavItems = (role) => [...NAV[role].items, ...NAV[role].footer];
export const isActive = (pathname, href) => pathname === href || pathname.startsWith(`${href}/`);
