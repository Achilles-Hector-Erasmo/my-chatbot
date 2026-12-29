import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EditBox, UserMessage } from "./UserMessage";

const bubble = (busy: boolean) => renderToStaticMarkup(createElement(UserMessage, { text: "Add a task", busy, acted: true, onEdit: () => {} }));
const box = (props = {}) =>
  renderToStaticMarkup(createElement(EditBox, { text: "Add a task", busy: false, acted: false, onSend: () => {}, onClose: () => {}, ...props }));
const WARNING = "Actions that already ran won&#x27;t be undone.";
const sendButton = (html: string) => html.match(/<button type="submit"[^>]*>/)?.[0];

describe("UserMessage", () => {
  it("shows the text with a labelled edit button, and no warning yet", () => {
    expect(bubble(false)).toContain("Add a task</div>");
    expect(bubble(false)).toContain('aria-label="Edit message"');
    expect(bubble(false)).not.toContain(WARNING);
  });

  it("can't be edited while a reply is running", () => {
    expect(bubble(true)).toMatch(/<button[^>]*disabled=""/);
    expect(bubble(false)).not.toContain('disabled=""');
  });
});

describe("EditBox", () => {
  it("starts with the old text, ready to send", () => {
    expect(box()).toContain(">Add a task</textarea>");
    expect(sendButton(box())).not.toContain("disabled=");
  });

  it("warns only when an action may have run", () => {
    expect(box({ acted: true })).toContain(WARNING);
    expect(box()).not.toContain(WARNING);
  });

  it("can't send an empty text, or while a reply is running", () => {
    expect(sendButton(box({ text: "  " }))).toContain("disabled=");
    expect(sendButton(box({ busy: true }))).toContain("disabled=");
  });
});
