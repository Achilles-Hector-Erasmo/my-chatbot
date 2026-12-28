import { describe, expect, it, vi } from "vitest";
import { stopControl } from "./stop";

const settled = () => new Promise((resolve) => setTimeout(resolve));
function setup(...answers: ({ ok: boolean; status: number } | Error)[]) {
  const post = vi.fn(async () => {
    const answer = answers.shift() ?? { ok: true, status: 204 };
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const onFail = vi.fn();
  return { post, onFail, stop: stopControl(onFail, post) };
}

describe("stopControl", () => {
  it("asks the server once, however often Stop is pressed", () => {
    const { post, stop } = setup();
    stop.known("m1");
    expect(post).not.toHaveBeenCalled();
    stop.press();
    stop.press();
    expect(post.mock.calls).toEqual([["m1"]]);
    expect(stop.pressed).toBe(true);
  });

  it("waits for the reply's id when Stop comes first", () => {
    const { post, stop } = setup();
    stop.press();
    expect(post).not.toHaveBeenCalled();
    stop.known("m1");
    expect(post.mock.calls).toEqual([["m1"]]);
  });

  it("is fine with a reply that just ended by itself", async () => {
    const { onFail, stop } = setup({ ok: false, status: 404 });
    stop.known("m1");
    stop.press();
    await settled();
    expect(onFail).not.toHaveBeenCalled();
  });

  it.each([["offline", new Error("offline")], ["a server error", { ok: false, status: 500 }]])("can be pressed again after %s", async (_name, answer) => {
    const { post, onFail, stop } = setup(answer);
    stop.known("m1");
    stop.press();
    await settled();
    expect(onFail).toHaveBeenCalledOnce();
    expect(stop.pressed).toBe(false);
    stop.press();
    expect(post).toHaveBeenCalledTimes(2);
  });
});
