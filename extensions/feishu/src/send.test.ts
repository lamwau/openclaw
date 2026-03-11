import { beforeEach, describe, expect, it, vi } from "vitest";

const resolveFeishuSendTargetMock = vi.hoisted(() => vi.fn());
const getFeishuRuntimeMock = vi.hoisted(() => vi.fn());
const messageCreateMock = vi.hoisted(() => vi.fn());
const messageReplyMock = vi.hoisted(() => vi.fn());

vi.mock("./send-target.js", () => ({
  resolveFeishuSendTarget: resolveFeishuSendTargetMock,
}));

vi.mock("./runtime.js", () => ({
  getFeishuRuntime: getFeishuRuntimeMock,
}));

import { sendCardFeishu, sendMessageFeishu } from "./send.js";

describe("Feishu send UUID dedupe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-11T01:19:00.000Z"));

    resolveFeishuSendTargetMock.mockReturnValue({
      client: {
        im: {
          message: {
            create: messageCreateMock,
            reply: messageReplyMock,
          },
        },
      },
      receiveId: "ou_target",
      receiveIdType: "open_id",
    });

    getFeishuRuntimeMock.mockReturnValue({
      channel: {
        text: {
          resolveMarkdownTableMode: vi.fn(() => "preserve"),
          convertMarkdownTables: vi.fn((text) => text),
        },
      },
    });

    messageCreateMock.mockResolvedValue({
      code: 0,
      data: { message_id: "om_create_1" },
    });
    messageReplyMock.mockResolvedValue({
      code: 0,
      data: { message_id: "om_reply_1" },
    });
  });

  it("adds a stable uuid for direct text sends within the retry window", async () => {
    await sendMessageFeishu({
      cfg: {} as never,
      to: "user:ou_target",
      text: "same body",
    });
    await sendMessageFeishu({
      cfg: {} as never,
      to: "user:ou_target",
      text: "same body",
    });

    const firstUuid = messageCreateMock.mock.calls[0]?.[0]?.data?.uuid as string | undefined;
    const secondUuid = messageCreateMock.mock.calls[1]?.[0]?.data?.uuid as string | undefined;

    expect(firstUuid).toMatch(/^[a-f0-9]{32}$/);
    expect(secondUuid).toBe(firstUuid);
  });

  it("scopes reply uuids to the replied message id", async () => {
    await sendMessageFeishu({
      cfg: {} as never,
      to: "user:ou_target",
      text: "reply body",
      replyToMessageId: "om_parent_1",
      replyInThread: true,
    });
    await sendMessageFeishu({
      cfg: {} as never,
      to: "user:ou_target",
      text: "reply body",
      replyToMessageId: "om_parent_2",
      replyInThread: true,
    });

    const firstCall = messageReplyMock.mock.calls[0]?.[0]?.data;
    const secondCall = messageReplyMock.mock.calls[1]?.[0]?.data;

    expect(firstCall?.uuid).toMatch(/^[a-f0-9]{32}$/);
    expect(firstCall?.uuid).not.toBe(secondCall?.uuid);
  });

  it("adds uuid to card sends too", async () => {
    await sendCardFeishu({
      cfg: {} as never,
      to: "user:ou_target",
      card: { schema: "2.0", body: { elements: [] } },
    });

    expect(messageCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          msg_type: "interactive",
          uuid: expect.stringMatching(/^[a-f0-9]{32}$/),
        }),
      }),
    );
  });
});
