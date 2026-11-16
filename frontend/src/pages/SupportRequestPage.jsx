import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  Form,
  Input,
  Progress,
  Result,
  Space,
  Tag,
  Upload,
} from 'antd'
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  CloudUploadOutlined,
  DeleteOutlined,
  FileImageOutlined,
  FilePdfOutlined,
  InfoCircleOutlined,
  LoadingOutlined,
  PaperClipOutlined,
  QuestionCircleOutlined,
  SendOutlined,
} from '@ant-design/icons'
import api from '../lib/api'
import { createIdempotencyKey } from '../lib/idempotency.js'
import {
  MAX_SUPPORT_ATTACHMENTS,
  SUPPORT_CONTENT_MAX_LENGTH,
  SUPPORT_CONTENT_MIN_LENGTH,
  SUPPORT_TITLE_MAX_LENGTH,
  SUPPORT_TITLE_MIN_LENGTH,
  createSubmissionLock,
  formatAttachmentSize,
  getSupportStatusLabel,
  isUncertainRequestError,
  retryFailedAttachments,
  submitSupportRequest,
  summarizeAttachmentResults,
  validateAttachmentMetadata,
  validateAttachmentSelection,
  validateSupportText,
} from './support-request-utils'
import { Link } from 'react-router-dom'
import './SupportRequestPage.css'

const { Dragger } = Upload
const { TextArea } = Input

const getNativeFile = (file) => file?.originFileObj || file

const getFileIcon = (fileName) => (
  String(fileName).toLowerCase().endsWith('.pdf')
    ? <FilePdfOutlined aria-hidden="true" />
    : <FileImageOutlined aria-hidden="true" />
)

const getResultStatus = (result) => {
  if (result?.outcome === 'success') {
    return { icon: <CheckCircleOutlined />, label: 'Đã tải lên', className: 'is-success' }
  }
  if (result?.outcome === 'uncertain') {
    return { icon: <QuestionCircleOutlined />, label: 'Chưa xác định', className: 'is-uncertain' }
  }
  return { icon: <CloseCircleOutlined />, label: 'Không thành công', className: 'is-failed' }
}

export default function SupportRequestPage() {
  const [form] = Form.useForm()
  const { message } = AntdApp.useApp()
  const [fileList, setFileList] = useState([])
  const [phase, setPhase] = useState('idle')
  const [feedback, setFeedback] = useState(null)
  const [attachmentError, setAttachmentError] = useState('')
  const [supportRequest, setSupportRequest] = useState(null)
  const [attachmentResults, setAttachmentResults] = useState([])
  const [progress, setProgress] = useState({ processed: 0, total: 0, currentName: '' })
  const submissionLock = useRef(createSubmissionLock())
  // Một khóa cho từng hành trình gửi: giữ nguyên khi kết quả chưa xác định để
  // gửi lại không tạo yêu cầu trùng; đổi khóa sau khi gửi thành công.
  const idempotencyKey = useRef(createIdempotencyKey())

  const isProcessing = phase === 'creating' || phase === 'uploading'
  const hasCreatedRequest = Boolean(supportRequest?.YCHT_MA)
  const resultSummary = useMemo(
    () => summarizeAttachmentResults(attachmentResults),
    [attachmentResults],
  )
  const retryableCount = attachmentResults.filter((result) => result.canRetry).length
  const shouldWarnBeforeLeaving = isProcessing || phase === 'partial' || phase === 'create-uncertain'

  useEffect(() => {
    if (!shouldWarnBeforeLeaving) return undefined
    const handleBeforeUnload = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    const handleLinkNavigation = (event) => {
      const anchor = event.target instanceof Element
        ? event.target.closest('a[href]')
        : null
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return
      const destination = new URL(anchor.href, window.location.href)
      if (destination.href === window.location.href) return
      const shouldLeave = window.confirm(
        'Yêu cầu hoặc tệp đính kèm chưa xử lý xong. Nếu rời trang, thao tác đã được máy chủ nhận vẫn có thể tiếp tục.',
      )
      if (!shouldLeave) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    document.addEventListener('click', handleLinkNavigation, true)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      document.removeEventListener('click', handleLinkNavigation, true)
    }
  }, [shouldWarnBeforeLeaving])

  const resetPage = () => {
    form.resetFields()
    setFileList([])
    setPhase('idle')
    setFeedback(null)
    setAttachmentError('')
    setSupportRequest(null)
    setAttachmentResults([])
    setProgress({ processed: 0, total: 0, currentName: '' })
  }

  const applyBackendFieldErrors = (error) => {
    const fields = (error?.details || [])
      .filter((detail) => ['tieuDe', 'noiDung'].includes(detail.field))
      .map((detail) => ({ name: detail.field, errors: [detail.message] }))
    if (fields.length) form.setFields(fields)
  }

  const handleFileListChange = ({ fileList: nextList }) => {
    setAttachmentError('')
    const validFiles = []
    let firstError = ''

    for (const item of nextList) {
      const file = getNativeFile(item)
      const error = validateAttachmentMetadata(file)
      if (error) {
        firstError ||= `${file?.name || 'Tệp'}: ${error}`
        continue
      }
      if (validFiles.length < MAX_SUPPORT_ATTACHMENTS) validFiles.push(item)
      else firstError ||= 'Mỗi yêu cầu chỉ được chọn tối đa 3 tệp.'
    }

    setFileList(validFiles)
    if (firstError) {
      setAttachmentError(firstError)
      message.error(firstError)
    }
  }

  const handleSubmit = async (values) => {
    if (!submissionLock.current.acquire()) return

    const files = fileList.map(getNativeFile)
    setFeedback(null)
    setAttachmentError('')
    setAttachmentResults([])
    setProgress({ processed: 0, total: files.length, currentName: '' })

    try {
      const fileValidation = await validateAttachmentSelection(files)
      if (!fileValidation.isValid) {
        const fileName = fileValidation.file?.name
        const errorMessage = fileName
          ? `${fileName}: ${fileValidation.error}`
          : fileValidation.error
        setAttachmentError(errorMessage)
        message.error(errorMessage)
        return
      }

      setPhase('creating')
      const result = await submitSupportRequest(api, values, files, {
        idempotencyKey: idempotencyKey.current,
        onCreated: (createdRequest) => {
          setSupportRequest(createdRequest)
          if (files.length) setPhase('uploading')
        },
        onProgress: (update) => {
          setAttachmentResults(update.results)
          setProgress({
            processed: update.results.length,
            total: update.total,
            currentName: update.phase === 'uploading' ? update.file.name : '',
          })
        },
      })

      setAttachmentResults(result.attachmentResults)
      const summary = summarizeAttachmentResults(result.attachmentResults)
      if (summary.failed || summary.uncertain) {
        setPhase('partial')
        setFeedback({
          type: 'warning',
          title: 'Yêu cầu đã được tạo nhưng tệp đính kèm chưa hoàn tất',
          description: summary.uncertain
            ? 'Có tệp chưa xác định được máy chủ đã lưu hay chưa. Hệ thống sẽ không tự động tải lại để tránh tạo tệp trùng.'
            : 'Một số tệp chưa được đính kèm thành công. Yêu cầu hỗ trợ vẫn đã được ghi nhận.',
        })
      } else {
        setPhase('success')
        form.resetFields()
        setFileList([])
        idempotencyKey.current = createIdempotencyKey()
      }
    } catch (error) {
      applyBackendFieldErrors(error)
      if (isUncertainRequestError(error)) {
        setPhase('create-uncertain')
        setFeedback({
          type: 'warning',
          title: 'Chưa xác định yêu cầu đã được lưu hay chưa',
          description: 'Kết nối bị gián đoạn sau khi gửi. Dữ liệu form được giữ nguyên; gửi lại cùng nội dung sẽ không tạo yêu cầu trùng vì hệ thống trả lại kết quả của lần gửi trước.',
        })
      } else {
        setPhase('error')
        setFeedback({
          type: 'error',
          title: 'Không thể gửi yêu cầu hỗ trợ',
          description: error?.status === 403
            ? 'Chỉ tài khoản người dùng thông thường mới được gửi yêu cầu hỗ trợ.'
            : error?.message || 'Vui lòng kiểm tra thông tin và thử lại.',
        })
      }
    } finally {
      submissionLock.current.release()
    }
  }

  const handleRetryAttachments = async () => {
    if (!supportRequest?.YCHT_MA || !retryableCount || !submissionLock.current.acquire()) return
    setPhase('uploading')
    setFeedback(null)
    setProgress({ processed: 0, total: retryableCount, currentName: '' })
    try {
      const results = await retryFailedAttachments(
        api,
        supportRequest.YCHT_MA,
        attachmentResults,
        {
          onProgress: (update) => setProgress({
            processed: update.results.length,
            total: update.total,
            currentName: update.phase === 'uploading' ? update.file.name : '',
          }),
        },
      )
      setAttachmentResults(results)
      const summary = summarizeAttachmentResults(results)
      if (summary.failed || summary.uncertain) {
        setPhase('partial')
        setFeedback({
          type: 'warning',
          title: 'Một số tệp vẫn chưa được đính kèm',
          description: summary.uncertain
            ? 'Không tự động thử lại tệp có kết quả chưa xác định để tránh tạo dữ liệu trùng.'
            : 'Bạn có thể hoàn tất yêu cầu với các tệp đã tải lên thành công.',
        })
      } else {
        setPhase('success')
        setFileList([])
      }
    } catch (error) {
      setPhase('partial')
      setFeedback({
        type: error?.status >= 500 ? 'error' : 'warning',
        title: 'Không thể hoàn tất việc thử tải lại tệp',
        description: error?.message
          || 'Yêu cầu hỗ trợ vẫn được giữ lại. Hãy kiểm tra kết quả từng tệp trước khi thử lại.',
      })
    } finally {
      submissionLock.current.release()
    }
  }

  const titleValidator = (_, value) => {
    const error = validateSupportText(value, {
      field: 'Tiêu đề',
      min: SUPPORT_TITLE_MIN_LENGTH,
      max: SUPPORT_TITLE_MAX_LENGTH,
    })
    return error ? Promise.reject(new Error(error)) : Promise.resolve()
  }

  const contentValidator = (_, value) => {
    const error = validateSupportText(value, {
      field: 'Nội dung',
      min: SUPPORT_CONTENT_MIN_LENGTH,
      max: SUPPORT_CONTENT_MAX_LENGTH,
    })
    return error ? Promise.reject(new Error(error)) : Promise.resolve()
  }

  if (phase === 'success' && hasCreatedRequest) {
    return (
      <div className="support-request-page">
        <Card className="support-result-card">
          <Result
            status="success"
            title="Yêu cầu đã được tiếp nhận"
            subTitle={(
              <Space direction="vertical" size={4}>
                <span>Trạng thái: <Tag color="blue">{getSupportStatusLabel(supportRequest?.YCHT_TRANG_THAI)}</Tag></span>
                {attachmentResults.length
                  ? <span>Đã đính kèm thành công {resultSummary.success}/{attachmentResults.length} tệp.</span>
                  : <span>Đội ngũ hỗ trợ đã nhận được nội dung của bạn.</span>}
              </Space>
            )}
            extra={[
              <div className="support-request-code" key="code">
                <span>Mã yêu cầu</span>
                <strong>{supportRequest.YCHT_MA}</strong>
              </div>,
              <Link to="/support/requests" key="history">
                Theo dõi các yêu cầu hỗ trợ
              </Link>,
              <Button type="primary" key="new" onClick={resetPage}>
                Gửi yêu cầu khác
              </Button>,
            ]}
          />
        </Card>
      </div>
    )
  }

  if (phase === 'partial' || (phase === 'uploading' && hasCreatedRequest)) {
    const progressPercent = progress.total
      ? Math.round((progress.processed / progress.total) * 100)
      : 0
    return (
      <div className="support-request-page">
        <div className="page-heading support-page-heading">
          <div className="support-heading-icon"><PaperClipOutlined /></div>
          <div>
            <h1>Tệp đính kèm yêu cầu hỗ trợ</h1>
            <p>Yêu cầu đã được tạo. Không tải lại trang trong khi tệp đang được xử lý.</p>
          </div>
        </div>
        <Card className="page-card support-form-card">
          <div className="support-request-id-row">
            <span>Mã yêu cầu</span>
            <strong>{supportRequest.YCHT_MA}</strong>
          </div>
          {phase === 'uploading' && (
            <div className="support-upload-progress" aria-live="polite">
              <Space>
                <LoadingOutlined />
                <strong>Đang tải tệp lên</strong>
              </Space>
              <p>{progress.currentName || 'Đang chuẩn bị...'}</p>
              <Progress percent={progressPercent} status="active" />
              <span>Đã xử lý {progress.processed}/{progress.total} tệp</span>
            </div>
          )}
          {feedback && phase !== 'uploading' && (
            <Alert
              className="support-feedback"
              type={feedback.type}
              showIcon
              title={feedback.title}
              description={feedback.description}
            />
          )}
          <div className="support-result-list" aria-label="Kết quả tải tệp">
            {attachmentResults.map((result, index) => {
              const status = getResultStatus(result)
              return (
                <div className={`support-result-file ${status.className}`} key={`${result.file.name}-${result.file.size}-${result.file.lastModified || index}-${index}`}>
                  <span className="support-file-icon">{getFileIcon(result.file.name)}</span>
                  <div>
                    <strong>{result.file.name}</strong>
                    <span>{formatAttachmentSize(result.file.size)}</span>
                  </div>
                  <Tag icon={status.icon}>{status.label}</Tag>
                </div>
              )
            })}
          </div>
          {phase !== 'uploading' && (
            <Space wrap className="support-result-actions">
              {retryableCount > 0 && (
                <Button type="primary" onClick={handleRetryAttachments}>
                  Thử tải lại {retryableCount} tệp an toàn
                </Button>
              )}
              <Button onClick={resetPage}>Hoàn tất</Button>
            </Space>
          )}
        </Card>
      </div>
    )
  }

  return (
    <div className="support-request-page">
      <div className="page-heading support-page-heading">
        <div className="support-heading-icon"><PaperClipOutlined /></div>
        <div>
          <h1>Gửi yêu cầu hỗ trợ</h1>
          <p>Mô tả vấn đề bạn gặp phải; đội ngũ Mekong Travel sẽ tiếp nhận yêu cầu.</p>
        </div>
        <Link className="ant-btn" to="/support/requests">
          Theo dõi yêu cầu của tôi
        </Link>
      </div>

      <div className="support-content-grid">
        <Card className="page-card support-form-card">
          {feedback && (
            <Alert
              className="support-feedback"
              type={feedback.type}
              showIcon
              closable={!isProcessing}
              title={feedback.title}
              description={feedback.description}
              onClose={() => setFeedback(null)}
            />
          )}

          <Form
            form={form}
            layout="vertical"
            requiredMark="optional"
            disabled={isProcessing}
            onFinish={handleSubmit}
            onValuesChange={() => {
              if (phase === 'error') setFeedback(null)
            }}
          >
            <Form.Item
              name="tieuDe"
              label="Tiêu đề"
              required
              validateTrigger="onBlur"
              rules={[{ validator: titleValidator }]}
              extra="Tóm tắt ngắn gọn vấn đề cần hỗ trợ."
            >
              <Input
                autoFocus
                showCount
                maxLength={SUPPORT_TITLE_MAX_LENGTH}
                placeholder="Ví dụ: Không thể đăng nhập tài khoản"
              />
            </Form.Item>

            <Form.Item
              name="noiDung"
              label="Nội dung"
              required
              validateTrigger="onBlur"
              rules={[{ validator: contentValidator }]}
              extra="Không nhập mật khẩu hoặc thông tin thanh toán vào nội dung."
            >
              <TextArea
                showCount
                maxLength={SUPPORT_CONTENT_MAX_LENGTH}
                rows={6}
                placeholder="Mô tả chi tiết tình huống, thao tác đã thực hiện và kết quả nhận được..."
              />
            </Form.Item>

            <Form.Item
              label="Tệp đính kèm"
              validateStatus={attachmentError ? 'error' : undefined}
              help={attachmentError || 'Không bắt buộc. Chấp nhận JPG, PNG, PDF; tối đa 3 tệp, mỗi tệp 5 MiB.'}
            >
              <Dragger
                accept=".jpg,.jpeg,.png,.pdf"
                beforeUpload={() => false}
                fileList={fileList}
                multiple
                disabled={isProcessing}
                showUploadList={false}
                onChange={handleFileListChange}
              >
                <p className="ant-upload-drag-icon"><CloudUploadOutlined /></p>
                <p className="ant-upload-text">Kéo thả tệp vào đây hoặc nhấn để chọn</p>
                <p className="ant-upload-hint">Tệp chỉ được tải lên sau khi bạn nhấn Gửi yêu cầu.</p>
              </Dragger>
            </Form.Item>

            {fileList.length > 0 && (
              <div className="support-selected-files" aria-label="Tệp đã chọn">
                {fileList.map((item) => {
                  const file = getNativeFile(item)
                  return (
                    <div className="support-selected-file" key={item.uid || `${file.name}-${file.size}`}>
                      <span className="support-file-icon">{getFileIcon(file.name)}</span>
                      <div>
                        <strong title={file.name}>{file.name}</strong>
                        <span>{formatAttachmentSize(file.size)}</span>
                      </div>
                      <Button
                        type="text"
                        danger
                        icon={<DeleteOutlined />}
                        aria-label={`Xóa tệp ${file.name}`}
                        onClick={() => setFileList((current) => current.filter((entry) => entry.uid !== item.uid))}
                      />
                    </div>
                  )
                })}
              </div>
            )}

            {isProcessing && (
              <Alert
                className="support-processing-note"
                type="info"
                showIcon
                icon={<LoadingOutlined />}
                title={phase === 'creating' ? 'Đang tạo yêu cầu hỗ trợ...' : 'Đang tải tệp đính kèm...'}
              />
            )}

            <Space wrap className="support-form-actions">
              <Button
                type="primary"
                htmlType="submit"
                size="large"
                loading={isProcessing}
                icon={<SendOutlined />}
              >
                {phase === 'create-uncertain' ? 'Gửi lại dù có thể trùng' : 'Gửi yêu cầu'}
              </Button>
              <Button size="large" disabled={isProcessing} onClick={resetPage}>Hủy</Button>
            </Space>
          </Form>
        </Card>

        <aside className="support-guidance" aria-label="Lưu ý khi gửi hỗ trợ">
          <Card className="support-guidance-card">
            <InfoCircleOutlined className="support-guidance-icon" />
            <h2>Để được hỗ trợ hiệu quả</h2>
            <ul>
              <li>Mô tả rõ thao tác dẫn đến vấn đề.</li>
              <li>Đính kèm ảnh chụp hoặc tài liệu liên quan nếu cần.</li>
              <li>Không chia sẻ mật khẩu hay dữ liệu thanh toán.</li>
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  )
}
