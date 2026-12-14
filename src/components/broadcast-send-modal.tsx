'use client'

import {
  Button,
  ConfirmationModal,
  toast,
  useDocumentInfo,
  useFormModified,
  useModal,
  useRouter,
} from '@payloadcms/ui'
import React, { useEffect, useState } from 'react'

import { usePluginApi } from './use-plugin-api.js'

interface SendBroadcastModalProps {
  buttonLabel?: string
  modalSlug?: string
  modalTitle?: string
}

/**
 * Sends a draft broadcast now, or schedules it. The confirmation shows how
 * many contacts it will go to.
 */
export const SendBroadcastModal: React.FC<SendBroadcastModalProps> = ({
  buttonLabel = 'Send broadcast',
  modalSlug = 'send-broadcast-modal',
  modalTitle = 'Send broadcast',
}) => {
  const { id, initialData } = useDocumentInfo()
  const modified = useFormModified()
  const { isModalOpen, toggleModal } = useModal()
  const router = useRouter()
  const post = usePluginApi()

  const [audience, setAudience] = useState<null | number>(null)
  const [audienceError, setAudienceError] = useState<null | string>(null)
  const [schedule, setSchedule] = useState(false)
  const [scheduledAt, setScheduledAt] = useState('')

  const isOpen = isModalOpen(modalSlug)
  const isDraft = initialData?.status === 'draft'

  useEffect(() => {
    if (!isOpen || !id) {
      return
    }

    const controller = new AbortController()
    setAudience(null)
    setAudienceError(null)

    post<{ count: number }>('/broadcast-audience', { broadcastId: id }, controller.signal)
      .then((result) => {
        if (result.ok) {
          setAudience(result.data.count)
        } else {
          setAudienceError(result.error)
        }
      })
      .catch(() => {})

    return () => controller.abort()
  }, [id, isOpen, post])

  if (!id) {
    return null
  }

  const handleConfirm = async () => {
    let scheduledISO: string | undefined

    if (schedule) {
      const date = new Date(scheduledAt)

      if (!scheduledAt || Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
        toast.error('Choose a time in the future to schedule the broadcast')
        return
      }

      scheduledISO = date.toISOString()
    }

    const result = await post('/send-broadcast', { broadcastId: id, scheduledAt: scheduledISO })

    if (!result.ok) {
      toast.error(result.error)
      return
    }

    toast.success(
      scheduledISO
        ? `Broadcast scheduled for ${new Date(scheduledISO).toLocaleString()}`
        : 'Broadcast queued for sending',
    )
    setSchedule(false)
    setScheduledAt('')
    router.refresh()
  }

  const audienceText =
    audienceError ??
    (audience === null
      ? 'Counting contacts…'
      : `This broadcast will go to ${audience} opted-in ${audience === 1 ? 'contact' : 'contacts'}.`)

  return (
    <>
      <Button
        disabled={modified || !isDraft}
        onClick={() => toggleModal(modalSlug)}
        size="medium"
      >
        {buttonLabel}
      </Button>

      <ConfirmationModal
        body={
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacer-3)' }}>
            <p style={{ margin: 0 }}>{audienceText}</p>
            <label style={{ alignItems: 'center', display: 'flex', gap: 'var(--spacer-2)' }}>
              <input
                aria-label="Schedule for later"
                checked={schedule}
                onChange={(e) => setSchedule(e.target.checked)}
                type="checkbox"
              />
              Schedule for later
            </label>
            {schedule && (
              <input
                aria-label="Send at"
                min={toLocalInputValue(new Date())}
                onChange={(e) => setScheduledAt(e.target.value)}
                style={{
                  background: 'var(--color-bg)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-small)',
                  color: 'var(--color-text)',
                  padding: 'var(--spacer-2)',
                }}
                type="datetime-local"
                value={scheduledAt}
              />
            )}
          </div>
        }
        confirmingLabel={schedule ? 'Scheduling…' : 'Sending…'}
        confirmLabel={schedule ? 'Schedule' : 'Send now'}
        heading={modalTitle}
        modalSlug={modalSlug}
        onConfirm={handleConfirm}
      />
    </>
  )
}

/**
 * Formats a date for a datetime-local input, in the browser's time zone.
 */
function toLocalInputValue(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}
