'use client'

import {
  Button,
  ConfirmationModal,
  toast,
  useDocumentInfo,
  useModal,
  useRouter,
} from '@payloadcms/ui'
import React from 'react'

import { usePluginApi } from './use-plugin-api.js'

const modalSlug = 'cancel-broadcast-modal'

/**
 * Cancels a scheduled broadcast (back to draft) or stops one that's sending.
 * Only shown while the broadcast is scheduled or sending.
 */
export const CancelBroadcastButton: React.FC = () => {
  const { id, initialData } = useDocumentInfo()
  const { toggleModal } = useModal()
  const router = useRouter()
  const post = usePluginApi()

  const status = initialData?.status

  if (!id || (status !== 'scheduled' && status !== 'sending')) {
    return null
  }

  const handleConfirm = async () => {
    const result = await post('/cancel-broadcast', { broadcastId: id })

    if (!result.ok) {
      toast.error(result.error)
      return
    }

    toast.success(status === 'scheduled' ? 'Schedule cancelled' : 'Broadcast cancelled')
    router.refresh()
  }

  return (
    <>
      <Button buttonStyle="secondary" onClick={() => toggleModal(modalSlug)} size="medium">
        {status === 'scheduled' ? 'Unschedule' : 'Cancel sending'}
      </Button>

      <ConfirmationModal
        body={
          status === 'scheduled'
            ? 'The broadcast will go back to draft so you can edit it or send it later.'
            : 'No more emails will be sent. Emails that have already gone out stay sent. A cancelled broadcast can’t be restarted, but you can duplicate it.'
        }
        confirmLabel={status === 'scheduled' ? 'Unschedule' : 'Cancel sending'}
        heading={status === 'scheduled' ? 'Unschedule broadcast' : 'Cancel broadcast'}
        modalSlug={modalSlug}
        onConfirm={handleConfirm}
      />
    </>
  )
}
