const test = require("node:test");
const assert = require("node:assert/strict");

const {
  assertIfMatchRequirement,
  formatETag,
  parseIfMatch,
  resolveExpectedVersion,
  setVersionETag,
  staleWriteError,
  versionConflictError,
} = require("../utils/version");

test("parseIfMatch chấp nhận ETag chuẩn, yếu, số trần và dấu *", () => {
  assert.deepEqual(parseIfMatch(undefined), { provided: false, expectedVersion: null });
  assert.deepEqual(parseIfMatch(""), { provided: false, expectedVersion: null });
  assert.deepEqual(parseIfMatch('"3"'), { provided: true, expectedVersion: 3 });
  assert.deepEqual(parseIfMatch('W/"7"'), { provided: true, expectedVersion: 7 });
  assert.deepEqual(parseIfMatch("12"), { provided: true, expectedVersion: 12 });
  assert.deepEqual(parseIfMatch("*"), { provided: true, expectedVersion: null });
});

test("parseIfMatch từ chối giá trị không phải phiên bản số", () => {
  for (const value of ["abc", '"3", "4"', "1.5", "-1", "W/", '"']) {
    assert.throws(
      () => parseIfMatch(value),
      (error) => error.statusCode === 400
        && error.code === "INVALID_IF_MATCH"
        && error.details[0].field === "If-Match",
      `phải từ chối ${value}`,
    );
  }
});

test("formatETag và setVersionETag chỉ gắn header khi có phiên bản", () => {
  assert.equal(formatETag(3), '"3"');
  assert.equal(formatETag(0), '"0"');
  assert.equal(formatETag(null), null);
  assert.equal(formatETag(undefined), null);

  const headers = {};
  setVersionETag({ set: (name, value) => { headers[name] = value; } }, 4);
  assert.deepEqual(headers, { ETag: '"4"' });

  const emptyHeaders = {};
  setVersionETag({ set: (name, value) => { emptyHeaders[name] = value; } }, null);
  assert.deepEqual(emptyHeaders, {});
});

test("resolveExpectedVersion dùng phiên bản vừa đọc khi client chưa gửi If-Match", () => {
  assert.equal(resolveExpectedVersion(5, { provided: false, expectedVersion: null }), 5);
  assert.equal(resolveExpectedVersion(5), 5);
  assert.equal(resolveExpectedVersion(5, { provided: true, expectedVersion: null }), 5);
  assert.equal(resolveExpectedVersion(undefined, { provided: false, expectedVersion: null }), undefined);
});

test("resolveExpectedVersion trả 412 khi If-Match cũ hơn dữ liệu hiện tại", () => {
  let thrown;
  try {
    resolveExpectedVersion(5, { provided: true, expectedVersion: 4 });
  } catch (error) {
    thrown = error;
  }

  assert.equal(thrown.statusCode, 412);
  assert.equal(thrown.code, "VERSION_CONFLICT");
  assert.equal(thrown.details[0].currentVersion, 5);
  assert.match(thrown.message, /tải lại/);
});

test("assertIfMatchRequirement chỉ bắt buộc khi bật REQUIRE_IF_MATCH", () => {
  assert.doesNotThrow(() => assertIfMatchRequirement({ provided: false }, { required: false }));
  assert.doesNotThrow(() => assertIfMatchRequirement({ provided: true }, { required: true }));
  assert.throws(
    () => assertIfMatchRequirement({ provided: false }, { required: true }),
    (error) => error.statusCode === 428
      && error.code === "PRECONDITION_REQUIRED"
      && error.details[0].field === "If-Match",
  );
});

test("lỗi xung đột phiên bản và lỗi cần thử lại có status/code ổn định", () => {
  const conflict = versionConflictError(9);
  assert.equal(conflict.statusCode, 412);
  assert.equal(conflict.code, "VERSION_CONFLICT");
  assert.equal(conflict.details[0].currentVersion, 9);

  const retry = staleWriteError();
  assert.equal(retry.statusCode, 409);
  assert.equal(retry.code, "CONFLICT_RETRY");
});
