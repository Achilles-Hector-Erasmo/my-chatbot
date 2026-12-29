import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "./MessageList";
import { pollReply } from "./poll";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const reply = (status: ChatMessage["status"]): ChatMessage => ({ id: "m1", role: "assistant", content: "Hel", status });

function setup(get: () => Promise<ChatMessage | null>) {
  const tab = { shown: true, changed: () => {} };
  const onReply = vi.fn();
  const getReply = vi.fn(get);
  const stop = pollReply("m1", onReply, getReply, {
    visible: () => tab.shown,
    onChange: (listener) => {
      tab.changed = listener;
      return () => (tab.changed = () => {});
    },
  });
  return { tab, onReply, getReply, stop };
}

describe("pollReply", () => {
  it("asks at once and every 2 s, until the reply is done", async () => {
    let status: ChatMessage["status"] = "streaming";
    const { onReply, getReply } = setup(async () => reply(status));
    await vi.advanceTimersByTimeAsync(4_000);
    expect(getReply).toHaveBeenCalledTimes(3);
    status = "complete";
    await vi.advanceTimersByTimeAsync(20_000);
    expect(getReply).toHaveBeenCalledTimes(4);
    expect(onReply).toHaveBeenLastCalledWith(reply("complete"));
  });

  it("doesn't ask while the tab is hidden, and asks at once when it is shown again", async () => {
    const { tab, getReply, stop } = setup(async () => reply("streaming"));
    await vi.advanceTimersByTimeAsync(0);
    tab.shown = false;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(getReply).toHaveBeenCalledTimes(1);
    tab.shown = true;
    tab.changed();
    expect(getReply).toHaveBeenCalledTimes(2);
    stop();
  });

  it("keeps asking after an error", async () => {
    const get = vi.fn<() => Promise<ChatMessage | null>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(reply("complete"));
    const { onReply } = setup(get);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(onReply.mock.calls).toEqual([[reply("complete")]]);
  });

  it("ends when the message is gone", async () => {
    const { onReply, getReply } = setup(async () => null);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(getReply).toHaveBeenCalledOnce();
    expect(onReply).toHaveBeenCalledWith(null);
  });

  it("ignores an answer that arrives after it was stopped", async () => {
    const { onReply, stop } = setup(async () => reply("complete"));
    stop();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(onReply).not.toHaveBeenCalled();
  });
});
