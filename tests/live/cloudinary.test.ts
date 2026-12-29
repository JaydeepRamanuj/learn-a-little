import { describe, test } from 'vitest'
import { createCloudinaryDriver } from '@/lib/storage/cloudinary'
import { storageContract } from '../helpers/storage-contract'

const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = process.env

if (cloudName && apiKey && apiSecret)
  describe('the real Cloudinary', () => {
    storageContract(createCloudinaryDriver({ cloudName, apiKey, apiSecret, folder: 'learn-a-little-test' }), fetch)
  })
else test.skip('Cloudinary keys are not set, so nothing about the real service was checked', () => {})
