import { getBrand } from "@/lib/brand-server";
import { COACH_ARTICLES, coachArticleText, type CoachArticle } from "@/lib/coach-help";


/** The coach articles this app shows, with {SITE} filled in. */
export async function coachArticles(): Promise<CoachArticle[]> {
  const { IS_IMPACT, SITE_DOMAIN } = await getBrand();
  const fill = (t: string) => t.replaceAll("{SITE}", SITE_DOMAIN);
  return COACH_ARTICLES.filter((a) => (IS_IMPACT ? !a.paidOnly : !a.originalOnly)).map((a) => ({
    ...a,
    intro: a.intro.map(fill),
    steps: a.steps?.map(fill),
    tips: a.tips?.map(fill),
  }));
}

/** Shape the shared help search wants. */
export const forSearch = (list: CoachArticle[]) => list.map((a) => ({ slug: a.slug, title: a.title, keywords: a.keywords, body: coachArticleText(a) }));
