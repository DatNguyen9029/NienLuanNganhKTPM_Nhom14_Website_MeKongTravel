// Máy trạng thái cho yêu cầu hỗ trợ:
//   CHO_XU_LY  → DANG_XU_LY | TU_CHOI
//   DANG_XU_LY → DA_XU_LY   | TU_CHOI
//   DA_XU_LY / TU_CHOI (trạng thái kết thúc): không chuyển sang trạng thái khác.
// Nội dung phản hồi vẫn được phép khi ở trạng thái kết thúc; chỉ khóa thay đổi trạng thái.
const SUPPORT_STATUS_TRANSITIONS = Object.freeze({
  CHO_XU_LY: Object.freeze(["DANG_XU_LY", "TU_CHOI"]),
  DANG_XU_LY: Object.freeze(["DA_XU_LY", "TU_CHOI"]),
  DA_XU_LY: Object.freeze([]),
  TU_CHOI: Object.freeze([]),
});

const SUPPORT_STATUSES = Object.freeze(Object.keys(SUPPORT_STATUS_TRANSITIONS));

const isSupportStatus = (status) => SUPPORT_STATUSES.includes(status);

const isSupportTransitionAllowed = (from, to) => (
  isSupportStatus(from) && isSupportStatus(to) && SUPPORT_STATUS_TRANSITIONS[from].includes(to)
);

const getSupportTransitionMessage = (from, to) => {
  const allowed = SUPPORT_STATUS_TRANSITIONS[from] ?? [];
  if (allowed.length === 0) {
    return `Yêu cầu đã ở trạng thái kết thúc (${from}) nên không thể chuyển sang ${to}.`;
  }
  return `Không thể chuyển trực tiếp từ ${from} sang ${to}. Chỉ được chuyển sang: ${allowed.join(", ")}.`;
};

module.exports = {
  SUPPORT_STATUS_TRANSITIONS,
  SUPPORT_STATUSES,
  getSupportTransitionMessage,
  isSupportTransitionAllowed,
};
