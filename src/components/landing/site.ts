/** The public site (#130). metadataBase and the canonical URLs use it. */
export const SITE_URL = 'https://mentoringmindsacademy.org';
export const SITE_NAME = 'Mentoring Minds Academy';
export const SITE_TITLE = 'Mentoring Minds Academy: math tutoring K-7';
export const SITE_DESCRIPTION =
  'Math tutoring for grades K-7 in Miami-Dade, with F.A.S.T. test prep. 1-on-1, small groups, in home or online.';
export const STEP_UP_URL = 'https://www.stepupforstudents.org';

/** Mrs. Elliott's public contact email (client request, 2026-12-01). The only email or contact on the public pages. */
export const CONTACT_EMAIL = 'mentoringminds3@gmail.com';
/** A mailto link to CONTACT_EMAIL, with the subject filled in when given. */
export const mailtoTutor = (subject?: string) =>
  `mailto:${CONTACT_EMAIL}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`;
/** The public footers' line under the links (client request, 2026-12-01). */
export const FOOTER_LINE = 'Learn in person and online · $50 an hour';
