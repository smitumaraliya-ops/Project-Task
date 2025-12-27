import { Hono } from 'hono'
import {
  PutObjectCommand,
  ListObjectsV2Command,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3'
import { r2 } from '../r2/client'

// const normalizePath = (path: string) => path.replace(/^\/+|\/+$/g, '')

function normalizePath(path: string) {
  return path
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .replace(/\/{2,}/g, '/')
}


const files = new Hono()
const BUCKET = process.env.R2_BUCKET_NAME!

files.post('/upload/*', async (c) => {
  try {
    const rawPathFolder = c.req.param('*') || ''
    const rawQueryFolder = c.req.query('folder') || ''

    // Prefer URL path, fallback to query param
    const rawFolder = rawPathFolder || rawQueryFolder

    const folder = rawFolder
      .replace(/^\/+/, '')
      .replace(/\/+$/, '')
      .replace(/\/{2,}/g, '/')

    const formData = await c.req.formData()
    const file = formData.get('file')

    if (!(file instanceof File)) {
      return c.json({ error: 'No file uploaded' }, 400)
    }

    const buffer = Buffer.from(await file.arrayBuffer())

    const key = folder
      ? `${folder}/${file.name}`
      : file.name

    const folderPath = folder
      ? `${folder}/`
      : '/'

    await r2.send(
      new PutObjectCommand({
        Bucket: BUCKET,
        Key: key,
        Body: buffer,
        ContentType: file.type || 'application/octet-stream',
      })
    )

    return c.json({
      success: true,
      key,
      folderPath,
      fileName: file.name
    })
  } catch (err: any) {
    return c.json({ error: err.message }, 500)
  }
})

files.get('/list/*', async (c) => {
  try {
    const rawPath =
      c.req.param('*') ||
      c.req.query('path') ||
      c.req.header('x-path') ||
      ''

    const cleanPath = normalizePath(rawPath)
    const prefix = cleanPath ? `${cleanPath}/` : ''

    const existsCheck = await r2.send(
      new ListObjectsV2Command({
        Bucket: BUCKET,
        Prefix: prefix,
        MaxKeys: 1,
      })
    )

    if (!existsCheck.Contents || existsCheck.Contents.length === 0) {
      return c.json({ error: 'Path not found' }, 404)
    }

    // 📂 Step 2: Actual folder listing
    const result = await r2.send(
      new ListObjectsV2Command({
        Bucket: BUCKET,
        Prefix: prefix,
        Delimiter: '/',
      })
    )

    const folders =
      result.CommonPrefixes?.map((p) =>
        p.Prefix!.replace(prefix, '').replace('/', '')
      ) ?? []

    const files =
      result.Contents?.filter((obj) => obj.Key !== prefix)
        .map((obj) => ({
          name: obj.Key!.replace(prefix, ''),
          size: obj.Size,
          // lastModified: obj.LastModified,
        })) ?? []

    console.log('rawPath:', rawPath);
    console.log('ClearPath:', cleanPath);
    console.log('Prefix:', prefix);
    // console.log('Files Path:', files); s


    return c.json({
      files
    })
  } catch (err: any) {
    console.error('LIST ERROR:', err)
    return c.json({ error: err.message }, 500)
  }
})

files.delete('/*', async (c) => {
  try {
    const key = c.req.param('key')

    if (!key) {
      return c.json({ error: 'Key is required' }, 400)
    }

    // 🔍 Check if file exists
    try {
      await r2.send(
        new HeadObjectCommand({
          Bucket: BUCKET,
          Key: key,
        })
      )
    } catch (err: any) {
      if (err?.$metadata?.httpStatusCode === 404) {
        return c.json(
          { error: 'File does not exist', key },
          404
        )
      }
      throw err
    }

    // 🗑️ Delete file
    await r2.send(
      new DeleteObjectCommand({
        Bucket: BUCKET,
        Key: key,
      })
    )

    return c.json({
      message: 'File deleted',
      key,
    })
  } catch (err: any) {
    console.error('DELETE ERROR:', err)
    return c.json({ error: err.message }, 500)
  }
})

export default files