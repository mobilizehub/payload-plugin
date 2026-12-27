import type { Config, Endpoint, TaskConfig } from 'payload'

import type { MobilizehubPluginConfig } from './types/index.js'

import { createSendAutoresponseTask } from './actions/hooks/sendAutoresponse.js'
import { generateBroadcastsCollection } from './collections/broadcasts/generateBroadcastsCollection.js'
import { generateContactsCollection } from './collections/contacts/generateContactsCollection.js'
import { generateDonationsCollection } from './collections/donations/generateDonationsCollection.js'
import { generateEmailsCollection } from './collections/emails/generateEmailsCollection.js'
import { generateFormSubmissionsCollection } from './collections/form-submissions/generateFormSubmissionsCollection.js'
import { generateFormsCollection } from './collections/forms/generateFormsCollection.js'
import { generateLetterSubmissionsCollection } from './collections/letter-submissions/generateLetterSubmissionsCollection.js'
import { generateLettersCollection } from './collections/letters/generateLettersCollection.js'
import { generateMembersCollection } from './collections/members/generateMembersCollection.js'
import { generateMembershipsCollection } from './collections/memberships/generateMembershipsCollection.js'
import { generatePetitionSignaturesCollection } from './collections/petition-signatures/generatePetitionSignaturesCollection.js'
import { generatePetitionsCollection } from './collections/petitions/generatePetitionsCollection.js'
import { generateTagsCollection } from './collections/tags/generateTagsCollection.js'
import { generateTransactionsCollection } from './collections/transactions/generateTransactionsCollection.js'
import { generateUnsubscribeTokensCollection } from './collections/unsubscribe-tokens/generateUnsubscribeTokens.js'
import {
  broadcastAudienceHandler,
  broadcastPreviewHandler,
  cancelBroadcastHandler,
} from './endpoints/broadcastAdminHandlers.js'
import { donationPaymentHandler } from './endpoints/donationPaymentHandler.js'
import { emailWebhookHandler } from './endpoints/emailWebhookHandler.js'
import { formSubmissionHandler } from './endpoints/formSubmissionHandler.js'
import { letterSubmissionHandler } from './endpoints/letterSubmissionHandler.js'
import { petitionSignatureHandler } from './endpoints/petitionSignatureHandler.js'
import { sendBroadcastHandler } from './endpoints/sendBroadcastHandler.js'
import { sendTestEmailHandler } from './endpoints/sendTestBroadcastHandler.js'
import { stripeWebhookHandler } from './endpoints/stripeWebhookHandler.js'
import { unsubscribeHandler } from './endpoints/unsubscribeHandler.js'
import { tenantCollectionSlugs } from './helpers/tenants.js'
import { membershipsEnabled } from './memberships/config.js'
import { donationsEnabled } from './payments/config.js'
import { createSendBroadcastsTask } from './tasks/sendBroadcastsTask.js'
import { createSendEmailTask } from './tasks/sendEmailTask.js'
import { scopeCollectionToTenant, tenantField } from './utils/tenant.js'

export * from './types/index.js'

export const mobilizehubPlugin =
  (pluginOptions: MobilizehubPluginConfig) =>
  (config: Config): Config => {
    if (!config.collections) {
      config.collections = []
    }

    const petitionsEnabled = pluginOptions.petitions !== false
    const lettersEnabled = pluginOptions.letters !== false

    const collections = [
      generateTagsCollection(pluginOptions),
      generateContactsCollection(pluginOptions),
      generateBroadcastsCollection(pluginOptions),
      generateEmailsCollection(pluginOptions),
      generateUnsubscribeTokensCollection(pluginOptions),
      generateFormSubmissionsCollection(pluginOptions),
      generateFormsCollection(pluginOptions),
      ...(petitionsEnabled
        ? [
            generatePetitionSignaturesCollection(pluginOptions),
            generatePetitionsCollection(pluginOptions),
          ]
        : []),
      ...(lettersEnabled
        ? [
            generateLetterSubmissionsCollection(pluginOptions),
            generateLettersCollection(pluginOptions),
          ]
        : []),
      ...(pluginOptions.payments
        ? [generateTransactionsCollection({ ...pluginOptions, payments: pluginOptions.payments })]
        : []),
      ...(pluginOptions.payments && donationsEnabled(pluginOptions)
        ? [generateDonationsCollection({ ...pluginOptions, payments: pluginOptions.payments })]
        : []),
      ...(membershipsEnabled(pluginOptions)
        ? [generateMembershipsCollection(pluginOptions), generateMembersCollection(pluginOptions)]
        : []),
    ]

    const tenantFieldName = tenantField(pluginOptions)

    if (tenantFieldName) {
      const tenantSlugs = tenantCollectionSlugs(pluginOptions)

      config.collections.push(
        ...collections.map((collection) =>
          tenantSlugs.includes(collection.slug)
            ? scopeCollectionToTenant(collection, tenantFieldName)
            : collection,
        ),
      )
    } else {
      config.collections.push(...collections)
    }

    if (pluginOptions.disabled) {
      return config
    }

    if (!config.endpoints) {
      config.endpoints = []
    }

    const endpoints: Endpoint[] = [
      {
        handler: sendBroadcastHandler(pluginOptions),
        method: 'post',
        path: '/send-broadcast',
      },
      {
        handler: cancelBroadcastHandler(pluginOptions),
        method: 'post',
        path: '/cancel-broadcast',
      },
      {
        handler: broadcastAudienceHandler(pluginOptions),
        method: 'post',
        path: '/broadcast-audience',
      },
      {
        handler: broadcastPreviewHandler(pluginOptions),
        method: 'post',
        path: '/broadcast-preview',
      },
      {
        handler: sendTestEmailHandler(pluginOptions),
        method: 'post',
        path: '/send-test-email',
      },
      {
        handler: unsubscribeHandler(pluginOptions),
        method: 'post',
        path: '/unsubscribe',
      },
      {
        handler: emailWebhookHandler(pluginOptions),
        method: 'post',
        path: '/webhooks/email',
      },
      {
        handler: formSubmissionHandler(pluginOptions),
        method: 'post',
        path: '/forms.createSubmission',
      },
    ]

    if (petitionsEnabled) {
      endpoints.push({
        handler: petitionSignatureHandler(pluginOptions),
        method: 'post',
        path: '/petitions.createSignature',
      })
    }

    if (pluginOptions.payments) {
      endpoints.push({
        handler: stripeWebhookHandler({ ...pluginOptions, payments: pluginOptions.payments }),
        method: 'post',
        path: '/webhooks/stripe',
      })
    }

    if (pluginOptions.payments && donationsEnabled(pluginOptions)) {
      endpoints.push({
        handler: donationPaymentHandler({ ...pluginOptions, payments: pluginOptions.payments }),
        method: 'post',
        path: '/donations.createPayment',
      })
    }

    if (lettersEnabled) {
      endpoints.push({
        handler: letterSubmissionHandler(pluginOptions),
        method: 'post',
        path: '/letters.createSubmission',
      })
    }

    config.endpoints = [...config.endpoints, ...endpoints]

    if (!config.jobs) {
      config.jobs = {
        tasks: [],
      }
    }

    const tasks: TaskConfig[] = [
      createSendBroadcastsTask(pluginOptions),
      createSendEmailTask(pluginOptions),
      createSendAutoresponseTask(pluginOptions),
    ]

    config.jobs.tasks = [...(config.jobs.tasks ?? []), ...tasks]

    return config
  }
