import { buildDailyStory } from './story.js';

export const LOCAL_STORY_PROVIDER = {
  id: 'local-template',
  label: '本地免费剧情引擎',
  description: '零额外成本，使用规则和模板生成每日剧情。',
};

export async function generateLocalDailyStory(payload) {
  return {
    provider: LOCAL_STORY_PROVIDER,
    story: buildDailyStory(payload),
  };
}
