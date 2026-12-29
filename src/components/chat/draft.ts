// Messages this page shows before it knows their id in the database. Pure, so it is tested without a browser.
const DRAFT = "draft-";

export const draftId = () => `${DRAFT}${crypto.randomUUID()}`;

/** The message a new question follows: the last one the server knows by this id. null = none, so the question comes first.
 *  A draft id that stays means the server never saved that message. */
export const lastSavedId = (messages: { id: string }[]) => messages.findLast((m) => !m.id.startsWith(DRAFT))?.id ?? null;
