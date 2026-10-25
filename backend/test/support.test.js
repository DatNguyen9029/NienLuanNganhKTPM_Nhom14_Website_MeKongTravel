const test = require("node:test");
const assert = require("node:assert/strict");

const { createSupportRepository } = require("../repositories/support.repository");
const { createSupportService } = require("../services/support.service");
const { createSupportRequestSchema } = require("../validators/support.validator");

const supportRequest = {
  YCHT_MA: "support-1",
  YCHT_TIEU_DE: "Khong the dang nhap",
  YCHT_NOI_DUNG: "Toi khong the dang nhap vao tai khoan.",
  YCHT_TRANG_THAI: "CHO_XU_LY",
  YCHT_NGAY_TAO: "2026-10-25 10:00:00",
  YCHT_NGAY_CAP_NHAT: null,
  ND_MA: "user-from-token",
};

test("T09 tao yeu cau ho tro bang userId tu JWT", async () => {
  let createArgs;
  const service = createSupportService({
    supportRepository: {
      create: async (args) => {
        createArgs = args;
        return supportRequest;
      },
    },
  });

  const result = await service.createRequest("user-from-token", {
    tieuDe: " Khong the dang nhap ",
    noiDung: " Toi khong the dang nhap vao tai khoan. ",
    ND_MA: "spoofed-user",
  });

  assert.deepEqual(createArgs, {
    userId: "user-from-token",
    tieuDe: "Khong the dang nhap",
    noiDung: "Toi khong the dang nhap vao tai khoan.",
  });
  assert.equal(result.YCHT_TRANG_THAI, "CHO_XU_LY");
});

test("T09 validate tieu de, noi dung va tu choi field ND_MA", () => {
  const valid = createSupportRequestSchema.validate({
    tieuDe: "Khong the dang nhap",
    noiDung: "Toi khong the dang nhap vao tai khoan.",
  });
  assert.equal(valid.error, undefined);

  const invalid = createSupportRequestSchema.validate({
    tieuDe: "Ngan",
    noiDung: "Qua ngan",
    ND_MA: "spoofed-user",
  }, { abortEarly: false });
  assert.ok(invalid.error);
  assert.equal(invalid.error.details.length, 3);
});

test("T09 dung parameterized SQL va gan trang thai CHO_XU_LY", async () => {
  const calls = [];
  const repository = createSupportRepository({
    async execute(sql, params) {
      calls.push({ sql, params });
      return calls.length === 1 ? [{ affectedRows: 1 }] : [[supportRequest]];
    },
  });

  await repository.create({
    userId: "user-from-token",
    tieuDe: "Khong the dang nhap",
    noiDung: "Toi khong the dang nhap vao tai khoan.",
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].params[1], "Khong the dang nhap");
  assert.equal(calls[0].params[2], "Toi khong the dang nhap vao tai khoan.");
  assert.equal(calls[0].params[3], "user-from-token");
  assert.equal(calls[0].sql.includes("Khong the dang nhap"), false);
  assert.ok(calls[0].sql.includes("'CHO_XU_LY'"));
  assert.deepEqual(calls[1].params, [calls[0].params[0]]);
});
