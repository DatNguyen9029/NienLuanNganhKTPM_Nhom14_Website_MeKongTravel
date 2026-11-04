import http from 'node:http';
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const frontendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const apiPort = Number(process.env.E2E_API_PORT || 3100)
const frontendPort = Number(process.env.E2E_FRONTEND_PORT || 4173)
let uploadedAttachmentCount = 0

const admin = {
  ND_MA: 'e2e-admin',
  ND_HO_TEN: 'Admin E2E',
  ND_EMAIL: 'e2e-admin@example.com',
  ND_VAI_TRO: 'ADMIN',
  ND_TRANG_THAI: 'HOAT_DONG',
  ND_NGAY_TAO: '2026-01-01T00:00:00.000Z',
  ND_NGAY_CAP_NHAT: null,
}

const user = {
  ND_MA: 'e2e-user',
  ND_HO_TEN: 'Người dùng E2E',
  ND_EMAIL: 'e2e-user@example.com',
  ND_VAI_TRO: 'USER',
  ND_TRANG_THAI: 'HOAT_DONG',
  ND_NGAY_TAO: '2026-01-01T00:00:00.000Z',
  ND_NGAY_CAP_NHAT: null,
}

const sender = {
  ND_MA: user.ND_MA,
  ND_HO_TEN: user.ND_HO_TEN,
  ND_EMAIL: user.ND_EMAIL,
}

let supportRequest = {
  YCHT_MA: 'support-e2e',
  YCHT_TIEU_DE: 'Yêu cầu E2E - kiểm tra hỗ trợ',
  YCHT_NOI_DUNG: 'Nội dung yêu cầu E2E hợp lệ.',
  YCHT_TRANG_THAI: 'CHO_XU_LY',
  YCHT_NGAY_TAO: '2026-01-01T00:00:00.000Z',
  YCHT_NGAY_CAP_NHAT: null,
  ND_MA: user.ND_MA,
}

let userStatus = 'HOAT_DONG'
let history = []

const attachments = [{
  TEP_MA: 'attachment-e2e',
  TEP_TEN: 'e2e-document.pdf',
  TEP_LOAI_MIME: 'application/pdf',
  TEP_DUNG_LUONG: 9,
  TEP_NGAY_TAI_LEN: '2026-01-01T00:05:00.000Z',
  YCHT_MA: supportRequest.YCHT_MA,
}]

const corsHeaders = (request) => ({
  'Access-Control-Allow-Origin': request.headers.origin || '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Expose-Headers': 'Content-Disposition',
})

const sendJson = (request, response, status, payload) => {
  response.writeHead(status, {
    ...corsHeaders(request),
    'Content-Type': 'application/json; charset=utf-8',
  })
  response.end(JSON.stringify(payload))
}

const readJson = async (request) => {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
}

const failure = (request, response, status, code, message) => {
  sendJson(request, response, status, {
    success: false,
    error: { code, message },
  })
}

const getRole = (request) => {
  const token = request.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (token === 'e2e-admin-token') return 'ADMIN'
  if (token === 'e2e-user-token') return 'USER'
  return null
}

const getListRequest = () => ({
  YCHT_MA: supportRequest.YCHT_MA,
  YCHT_TIEU_DE: supportRequest.YCHT_TIEU_DE,
  YCHT_TRANG_THAI: supportRequest.YCHT_TRANG_THAI,
  YCHT_NGAY_TAO: supportRequest.YCHT_NGAY_TAO,
  YCHT_NGAY_CAP_NHAT: supportRequest.YCHT_NGAY_CAP_NHAT,
  sender,
})

const handleApiRequest = async (request, response) => {
  const originHeaders = corsHeaders(request)
  if (request.method === 'OPTIONS') {
    response.writeHead(204, originHeaders)
    response.end()
    return
  }

  const url = new URL(request.url, `http://127.0.0.1:${apiPort}`)
  const pathname = url.pathname.replace(/^\/api/, '')
  const role = getRole(request)

  if (request.method === 'POST' && pathname === '/auth/login') {
    const body = await readJson(request)
    const account = body.email === admin.ND_EMAIL ? admin : body.email === user.ND_EMAIL ? user : null
    if (!account || body.matKhau !== 'Password123') {
      return failure(request, response, 401, 'AUTH_INVALID_CREDENTIALS', 'Thông tin đăng nhập không chính xác.')
    }
    if (account.ND_MA === user.ND_MA && userStatus === 'DA_KHOA') {
      return failure(request, response, 401, 'AUTH_ACCOUNT_LOCKED', 'Tài khoản đã bị khóa.')
    }
    return sendJson(request, response, 200, {
      success: true,
      data: {
        accessToken: account.ND_MA === admin.ND_MA ? 'e2e-admin-token' : 'e2e-user-token',
        tokenType: 'Bearer',
        user: { ...account, ND_TRANG_THAI: account.ND_MA === user.ND_MA ? userStatus : account.ND_TRANG_THAI },
      },
    })
  }

  if (request.method === 'POST' && pathname === '/auth/logout') {
    return sendJson(request, response, 200, { success: true, data: { message: 'Đã đăng xuất.' } })
  }

  if (!role) return failure(request, response, 401, 'AUTH_TOKEN_MISSING', 'Vui lòng đăng nhập.')

  if (request.method === 'GET' && pathname === '/support') {
    if (role !== 'USER') return failure(request, response, 403, 'AUTH_USER_REQUIRED', 'Không đủ quyền.')
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize')) || 10))
    const requests = supportRequest.ND_MA === user.ND_MA ? [getListRequest()] : []
    return sendJson(request, response, 200, {
      success: true,
      data: {
        supportRequests: requests.slice((page - 1) * pageSize, page * pageSize),
        pagination: {
          page,
          pageSize,
          total: requests.length,
          totalPages: requests.length ? Math.ceil(requests.length / pageSize) : 0,
        },
      },
    })
  }

  if (request.method === 'POST' && pathname === '/support') {
    if (role !== 'USER') return failure(request, response, 403, 'AUTH_USER_REQUIRED', 'Không đủ quyền.')
    const body = await readJson(request)
    supportRequest = {
      ...supportRequest,
      YCHT_TIEU_DE: body.tieuDe,
      YCHT_NOI_DUNG: body.noiDung,
      YCHT_TRANG_THAI: 'CHO_XU_LY',
      YCHT_NGAY_CAP_NHAT: null,
    }
    history = []
    return sendJson(request, response, 201, { success: true, data: { supportRequest } })
  }

  const supportAttachmentUploadMatch = pathname.match(/^\/support\/([^/]+)\/attachments$/)
  if (supportAttachmentUploadMatch && request.method === 'POST') {
    if (role !== 'USER') return failure(request, response, 403, 'AUTH_USER_REQUIRED', 'Không đủ quyền.')
    if (decodeURIComponent(supportAttachmentUploadMatch[1]) !== supportRequest.YCHT_MA
      || supportRequest.ND_MA !== user.ND_MA) {
      return failure(request, response, 404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy yêu cầu.')
    }

    request.resume()
    request.once('end', () => {
      uploadedAttachmentCount += 1
      const attachment = {
        TEP_MA: `attachment-e2e-${uploadedAttachmentCount}`,
        TEP_TEN: `e2e-upload-${uploadedAttachmentCount}.pdf`,
        TEP_LOAI_MIME: 'application/pdf',
        TEP_DUNG_LUONG: 9,
        TEP_NGAY_TAI_LEN: '2026-01-01T00:05:00.000Z',
        YCHT_MA: supportRequest.YCHT_MA,
      }
      attachments.push(attachment)
      sendJson(request, response, 201, { success: true, data: { attachment } })
    })
    return
  }

  const userSupportDetailMatch = pathname.match(/^\/support\/([^/]+)$/)
  if (userSupportDetailMatch && request.method === 'GET') {
    if (role !== 'USER') return failure(request, response, 403, 'AUTH_USER_REQUIRED', 'Không đủ quyền.')
    if (decodeURIComponent(userSupportDetailMatch[1]) !== supportRequest.YCHT_MA
      || supportRequest.ND_MA !== user.ND_MA) {
      return failure(request, response, 404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy yêu cầu.')
    }
    return sendJson(request, response, 200, {
      success: true,
      data: {
        supportRequest: {
          ...supportRequest,
          attachments,
          history: history.map((entry) => ({
            ...entry,
            admin: { ND_HO_TEN: entry.admin.ND_HO_TEN },
          })),
        },
      },
    })
  }

  if (pathname === '/admin/users' && request.method === 'GET') {
    if (role !== 'ADMIN') return failure(request, response, 403, 'AUTH_ADMIN_REQUIRED', 'Không đủ quyền.')
    const search = (url.searchParams.get('search') || '').toLowerCase()
    const userRow = { ...user, ND_TRANG_THAI: userStatus }
    const users = [admin, userRow].filter((entry) => (
      !search || `${entry.ND_HO_TEN} ${entry.ND_EMAIL}`.toLowerCase().includes(search)
    ))
    const filtered = url.searchParams.get('status')
    const matching = filtered ? users.filter((entry) => entry.ND_TRANG_THAI === filtered) : users
    return sendJson(request, response, 200, {
      success: true,
      data: {
        users: matching,
        pagination: { page: 1, pageSize: 20, total: matching.length, totalPages: matching.length ? 1 : 0 },
      },
    })
  }

  const userStatusMatch = pathname.match(/^\/admin\/users\/([^/]+)\/status$/)
  if (userStatusMatch && request.method === 'PATCH') {
    if (role !== 'ADMIN') return failure(request, response, 403, 'AUTH_ADMIN_REQUIRED', 'Không đủ quyền.')
    if (decodeURIComponent(userStatusMatch[1]) !== user.ND_MA) {
      return failure(request, response, 404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy người dùng.')
    }
    const body = await readJson(request)
    userStatus = body.trangThai
    return sendJson(request, response, 200, {
      success: true,
      data: { user: { ...user, ND_TRANG_THAI: userStatus } },
    })
  }

  if (pathname === '/admin/support' && request.method === 'GET') {
    if (role !== 'ADMIN') return failure(request, response, 403, 'AUTH_ADMIN_REQUIRED', 'Không đủ quyền.')
    const search = (url.searchParams.get('search') || '').toLowerCase()
    const status = url.searchParams.get('status')
    const matching = [getListRequest()].filter((entry) => (
      (!search || `${entry.YCHT_TIEU_DE} ${sender.ND_HO_TEN} ${sender.ND_EMAIL}`.toLowerCase().includes(search))
      && (!status || entry.YCHT_TRANG_THAI === status)
    ))
    return sendJson(request, response, 200, {
      success: true,
      data: {
        supportRequests: matching,
        pagination: { page: 1, pageSize: 20, total: matching.length, totalPages: matching.length ? 1 : 0 },
      },
    })
  }

  const supportDetailMatch = pathname.match(/^\/admin\/support\/([^/]+)$/)
  if (supportDetailMatch && request.method === 'GET') {
    if (role !== 'ADMIN') return failure(request, response, 403, 'AUTH_ADMIN_REQUIRED', 'Không đủ quyền.')
    if (decodeURIComponent(supportDetailMatch[1]) !== supportRequest.YCHT_MA) {
      return failure(request, response, 404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy yêu cầu.')
    }
    return sendJson(request, response, 200, {
      success: true,
      data: { supportRequest: { ...supportRequest, sender, attachments, history } },
    })
  }

  if (supportDetailMatch && request.method === 'PATCH') {
    if (role !== 'ADMIN') return failure(request, response, 403, 'AUTH_ADMIN_REQUIRED', 'Không đủ quyền.')
    if (decodeURIComponent(supportDetailMatch[1]) !== supportRequest.YCHT_MA) {
      return failure(request, response, 404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy yêu cầu.')
    }
    const body = await readJson(request)
    const previousStatus = supportRequest.YCHT_TRANG_THAI
    if (body.trangThai) supportRequest.YCHT_TRANG_THAI = body.trangThai
    supportRequest.YCHT_NGAY_CAP_NHAT = '2026-01-01T00:10:00.000Z'
    const historyEntry = {
      LSHT_MA: 'history-e2e',
      LSHT_LOAI_THAO_TAC: body.trangThai ? 'CAP_NHAT_TRANG_THAI' : 'PHAN_HOI',
      LSHT_TRANG_THAI_CU: body.trangThai ? previousStatus : null,
      LSHT_TRANG_THAI_MOI: body.trangThai || null,
      LSHT_NOI_DUNG: body.noiDung || null,
      LSHT_NGAY_TAO: supportRequest.YCHT_NGAY_CAP_NHAT,
      admin: { ND_MA: admin.ND_MA, ND_HO_TEN: admin.ND_HO_TEN, ND_EMAIL: admin.ND_EMAIL },
    }
    history = [...history, historyEntry]
    return sendJson(request, response, 200, {
      success: true,
      data: { supportRequest: { ...supportRequest, sender }, historyEntry },
    })
  }

  const downloadMatch = pathname.match(/^\/support\/attachments\/([^/]+)\/download$/)
  if (downloadMatch && request.method === 'GET') {
    const attachment = attachments.find((item) => item.TEP_MA === decodeURIComponent(downloadMatch[1]))
    if (!attachment) return failure(request, response, 404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy tệp.')
    const isOwner = role === 'USER'
      && supportRequest.ND_MA === user.ND_MA
      && attachment.YCHT_MA === supportRequest.YCHT_MA
    if (role !== 'ADMIN' && !isOwner) return failure(request, response, 403, 'ATTACHMENT_FORBIDDEN', 'Không đủ quyền.')
    response.writeHead(200, {
      ...originHeaders,
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="e2e-document.pdf"',
    })
    response.end(Buffer.from('%PDF-test', 'ascii'))
    return
  }

  return failure(request, response, 404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy tài nguyên.')
}

const apiServer = http.createServer((request, response) => {
  handleApiRequest(request, response).catch((error) => {
    failure(request, response, 500, 'E2E_MOCK_ERROR', error.message)
  })
})

const vitePath = path.join(frontendDirectory, 'node_modules', 'vite', 'bin', 'vite.js')
const vite = spawn(process.execPath, [
  vitePath,
  '--host',
  '127.0.0.1',
  '--port',
  String(frontendPort),
  '--strictPort',
], {
  cwd: frontendDirectory,
  env: { ...process.env, VITE_API_BASE_URL: `http://127.0.0.1:${apiPort}/api` },
  stdio: 'inherit',
})

let shuttingDown = false
const shutdown = () => {
  if (shuttingDown) return
  shuttingDown = true
  vite.kill()
  apiServer.close()
}

apiServer.listen(apiPort, '127.0.0.1')
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
vite.on('exit', (code) => {
  shutdown()
  process.exitCode = code || 0
})
