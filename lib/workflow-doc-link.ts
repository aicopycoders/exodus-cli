/** Only return the edit link for this Doc. Keep Drive's ordinary viewing option. */
export function workflowDocLink(value: unknown, createdId?: string): string | undefined {
  const prefix = "https://docs.google.com/document/d/";
  const id = createdId ?? (typeof value === "string" && value.startsWith(prefix)
    ? value.slice(prefix.length).split("/")[0] : undefined);
  if (typeof id !== "string" || !/^[\w-]+$/.test(id)) return;
  const edit = prefix + id + "/edit";
  if (value === edit + "?usp=drivesdk") return value;
  if (createdId || value === edit) return edit;
}
