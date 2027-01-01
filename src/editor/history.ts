import type { EditorDocument } from "../shared/types";

export class EditorHistory {
  private past: EditorDocument[] = [];
  private future: EditorDocument[] = [];

  constructor(private current: EditorDocument) {}

  get value(): EditorDocument {
    return this.current;
  }

  get undoCount(): number {
    return this.past.length;
  }

  get redoCount(): number {
    return this.future.length;
  }

  snapshot(): EditorDocument {
    return structuredClone(this.current);
  }

  commit(next: EditorDocument): void {
    this.past.push(structuredClone(this.current));
    this.current = structuredClone(next);
    this.future = [];
  }

  replace(next: EditorDocument): void {
    this.current = structuredClone(next);
  }

  undo(): EditorDocument {
    const previous = this.past.pop();
    if (!previous) return this.current;
    this.future.push(structuredClone(this.current));
    this.current = previous;
    return this.current;
  }

  redo(): EditorDocument {
    const next = this.future.pop();
    if (!next) return this.current;
    this.past.push(structuredClone(this.current));
    this.current = next;
    return this.current;
  }
}
