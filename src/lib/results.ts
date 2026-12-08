// Client results for the coaching page (/coaching). Empty for now, so the section doesn't show.
// Add a result once the client has agreed (in writing) to their photos and story being used publicly.
// photo: a path under /public (e.g. "/results/lauri.jpg"), name: first name only, line: one short sentence.
export type Result = { photo: string; name: string; line: string };

export const RESULTS: Result[] = [];
