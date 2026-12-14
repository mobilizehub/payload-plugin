'use client'

import { Button, Drawer, toast, useDocumentInfo, useFormModified, useModal } from '@payloadcms/ui'
import React, { useCallback, useState } from 'react'

import { isValidEmail } from '../utils/email.js'
import { usePluginApi } from './use-plugin-api.js'

interface TestBroadcastDrawerProps {
  broadcastId?: string
  buttonLabel?: string
}

export const SendTestBroadcastDrawer: React.FC<TestBroadcastDrawerProps> = ({
  buttonLabel = 'Test email',
}) => {
  const [email, setEmail] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const { id, initialData } = useDocumentInfo()
  const { toggleModal } = useModal()
  const modified = useFormModified()
  const post = usePluginApi()

  const isDraft = initialData?.status === 'draft'

  const drawerSlug = 'test-broadcast-drawer'

  const handleSendTest = useCallback(async () => {
    setError(null)

    if (!email) {
      setError('Please enter an email address')
      return
    }

    if (!isValidEmail(email)) {
      setError('Please enter a valid email address')
      return
    }

    setIsLoading(true)

    const result = await post('/send-test-email', { broadcastId: id, testEmail: email })

    setIsLoading(false)

    if (result.ok) {
      setEmail('')
      toast.success('Test broadcast sent successfully')
      toggleModal(drawerSlug)
    } else {
      toast.error('Failed to send test broadcast')
      setError(result.error)
    }
  }, [email, id, post, toggleModal])

  if (!id) {
    return null
  }

  return (
    <>
      <Button disabled={!isDraft || modified} onClick={() => toggleModal(drawerSlug)} size="medium">
        {buttonLabel}
      </Button>

      <Drawer slug={drawerSlug} title="Send test">
        <form className="form" noValidate onSubmit={handleSendTest}>
          <div className="render-fields">
            {error && (
              <div
                className="field-type"
                style={{
                  backgroundColor: 'var(--color-bg-danger-tertiary)',
                  border: '1px solid var(--color-border-danger)',
                  borderRadius: '4px',
                  color: 'var(--color-text-danger)',
                  marginBottom: 'var(--spacer-3)',
                  padding: '0.75rem',
                }}
              >
                {error}
              </div>
            )}

            <div className="field-type text">
              <label className="field-label" htmlFor="field-test-email">
                Email Address
                <span className="required">*</span>
              </label>
              <div className="field-type__wrap">
                <input
                  aria-label="Email address"
                  data-rtl="false"
                  disabled={isLoading}
                  id="field-test-email"
                  name="testEmail"
                  onChange={(e) => {
                    setEmail(e.target.value)
                    setError(null)
                  }}
                  placeholder="name@example.com"
                  type="email"
                  value={email}
                />
              </div>
              <div className="field-description field-description-testEmail">
                A test version of this broadcast will be sent to the email address above. The test
                email will be clearly marked as a test.
              </div>
            </div>
          </div>

          <div className="form-submit">
            <button
              aria-label="Send test broadcast"
              className="btn btn--icon-style-without-border btn--size-medium btn--style-primary"
              disabled={isLoading || !email}
              type="submit"
            >
              <span className="btn__content">
                <span className="btn__label">{isLoading ? 'Sending...' : 'Send test'}</span>
              </span>
            </button>
          </div>
        </form>
      </Drawer>
    </>
  )
}
