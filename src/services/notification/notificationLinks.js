const base = () => process.env.FRONTEND_URL ?? 'http://localhost:5173';

export function ticketLink(ticketId) {
  return `${base()}/tickets/${ticketId}`;
}

export function changeLink(changeId) {
  return `${base()}/changes/${changeId}`;
}

export function problemLink(problemId) {
  return `${base()}/problems/${problemId}`;
}

export function kbArticleLink(articleId) {
  return `${base()}/kb/articles/${articleId}`;
}

export function assetLink(assetId) {
  return `${base()}/assets/${assetId}`;
}
