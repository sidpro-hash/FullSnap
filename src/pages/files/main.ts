import { runtimeUrl } from "../../shared/api";
import { clearCaptures, deleteCapture, listCaptures } from "../../shared/db";

const listEl = document.getElementById("list")!;

async function render(): Promise<void> {
  const items = await listCaptures();
  listEl.replaceChildren();
  if (items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No screenshots saved yet.";
    listEl.appendChild(empty);
    return;
  }
  for (const item of items) {
    const row = document.createElement("div");
    row.className = "file-item";

    const info = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = item.title || "Screenshot";
    const url = document.createElement("div");
    url.className = "muted";
    url.textContent = item.url;
    const meta = document.createElement("div");
    meta.className = "muted";
    const when = new Date(item.createdAt).toLocaleString();
    meta.textContent = `${when} · ${item.width}×${item.height}px${item.partCount > 1 ? ` · ${item.partCount} parts` : ""}`;
    info.append(title, url, meta);

    const actions = document.createElement("div");
    actions.className = "row";
    for (const [label, attr, value] of [
      ["Open", "data-open", item.id],
      ["Edit", "data-edit", item.id],
      ["Delete", "data-delete", item.id],
    ] as const) {
      const button = document.createElement("button");
      button.className = label === "Open" ? "btn primary" : "btn";
      button.textContent = label;
      button.setAttribute(attr, value);
      actions.appendChild(button);
    }

    row.append(info, actions);
    listEl.appendChild(row);
  }
}

listEl.addEventListener("click", async (event) => {
  const target = event.target as HTMLElement;
  const openId = target.getAttribute("data-open");
  const editId = target.getAttribute("data-edit");
  const deleteId = target.getAttribute("data-delete");
  if (openId) location.href = runtimeUrl(`result.html?id=${openId}`);
  if (editId) location.href = runtimeUrl(`editor.html?id=${editId}`);
  if (deleteId) {
    await deleteCapture(deleteId);
    await render();
  }
});

document.getElementById("clearBtn")!.addEventListener("click", async () => {
  await clearCaptures();
  await render();
});

void render();
