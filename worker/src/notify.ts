export async function pushNtfy(
  baseUrl: string,
  topic: string,
  body: string,
  opts: {
    title?: string;
    priority?: number;
    tags?: string[];
    markdown?: boolean;
    click?: string;
  } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const headers: Record<string, string> = {};
  if (opts.title) headers["Title"] = opts.title;
  if (opts.priority) headers["Priority"] = String(opts.priority);
  if (opts.tags?.length) headers["Tags"] = opts.tags.join(",");
  if (opts.markdown) headers["Markdown"] = "yes";
  if (opts.click) headers["Click"] = opts.click;

  const res = await fetchImpl(`${baseUrl}/${encodeURIComponent(topic)}`, {
    method: "POST",
    body,
    headers,
  });
  if (!res.ok) {
    throw new Error(`ntfy ${topic} -> ${res.status}`);
  }
}
