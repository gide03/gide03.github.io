// All posts, newest first. A folder in posts/ whose name starts with "_" is not a post.
export type Lang = 'en' | 'id';
export interface Text { meta: { title: string; date: string; summary: string; stack?: string }; minutes: number; html: string }
export interface Post { name: string; text: Record<Lang, Text> }

const texts = import.meta.glob<Text>(['../posts/*/{en,id}.md', '!../posts/_*/**'], { eager: true, import: 'default' });

const names = [...new Set(Object.keys(texts).map(path => path.split('/')[2]))];
export const POSTS: Post[] = names.map(name => {
  const en = texts[`../posts/${name}/en.md`], id = texts[`../posts/${name}/id.md`];
  return { name, text: { en: en ?? id, id: id ?? en } };
}).sort((a, b) => b.text.en.meta.date.localeCompare(a.text.en.meta.date));
