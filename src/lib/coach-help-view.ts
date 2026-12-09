import { IS_IMPACT, SITE_DOMAIN } from "@/lib/brand";
import { COACH_ARTICLES, coachArticleText, type CoachArticle } from "@/lib/coach-help";

const fill = (t: string) => t.replaceAll("{SITE}", SITE_DOMAIN);

/** The coach articles this app shows, with {SITE} filled in. */
export function coachArticles(): CoachArticle[] {
  return COACH_ARTICLES.filter((a) => IS_IMPACT || !a.originalOnly).map((a) => ({
    ...a,
    intro: a.intro.map(fill),
    steps: a.steps?.map(fill),
    tips: a.tips?.map(fill),
  }));
}

/** Shape the shared help search wants. */
export const forSearch = (list: CoachArticle[]) => list.map((a) => ({ slug: a.slug, title: a.title, keywords: a.keywords, body: coachArticleText(a) }));
