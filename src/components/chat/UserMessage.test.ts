import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EditBox, UserMessage } from "./UserMessage";

const bubble = (busy: boolean, props = {}) =>
  renderToStaticMarkup(createElement(UserMessage, { id: "q2", text: "Add a task", busy, acted: true, onEdit: () => {}, onShowVersion: () => {}, ...props }));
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

describe("the version switch", () => {
  const arrows = (html: string) => [...html.matchAll(/<button[^>]*aria-disabled="(\w+)"[^>]*aria-label="(\w+) version"/g)].map((m) => [m[2], m[1]]);

  it("is only there when the question was edited", () => {
    expect(bubble(false)).not.toContain("version");
    expect(bubble(false, { versions: ["q2"] })).not.toContain("version");
  });

  it("says which version is shown, and turns off the arrow that leads nowhere", () => {
    const last = bubble(false, { versions: ["q1", "q2"] });
    expect(last).toContain('aria-label="Version 2 of 2"');
    expect(arrows(last)).toEqual([["Previous", "false"], ["Next", "true"]]);
    expect(arrows(bubble(false, { versions: ["q1", "q2", "q3"] }))).toEqual([["Previous", "false"], ["Next", "false"]]);
    expect(arrows(bubble(false, { versions: ["q2", "q3"] }))).toEqual([["Previous", "true"], ["Next", "false"]]);
  });

  it("is off while a reply is running", () => {
    expect(arrows(bubble(true, { versions: ["q1", "q2", "q3"] }))).toEqual([["Previous", "true"], ["Next", "true"]]);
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
