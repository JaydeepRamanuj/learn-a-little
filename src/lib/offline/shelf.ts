import { partFile, type Kept } from './copy'

const NAME = 'learn-a-little'
/** One record for each episode, by person and episode. */
const EPISODES = 'episodes'
/** Its files, by person, episode and name. */
const FILES = 'files'

const answerTo = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
/** An array sorts after every text, so this is everything whose key begins with these. */
const within = (...start: string[]) => IDBKeyRange.bound(start, [...start, []])

/** Downloaded episodes, in the browser's own database. */
export class Shelf {
  private database: Promise<IDBDatabase> | undefined

  constructor(private readonly personId: string) {}

  episodes(): Promise<Kept[]> {
    return this.run('readonly', (stores) => answerTo(stores.episodes.getAll(within(this.personId))))
  }

  file(episodeId: string, name: string): Promise<Blob | undefined> {
    return this.run('readonly', (stores) => answerTo(stores.files.get([this.personId, episodeId, name])))
  }

  async putFile(episodeId: string, name: string, file: Blob): Promise<void> {
    await this.run('readwrite', (stores) => answerTo(stores.files.put(file, [this.personId, episodeId, name])))
  }

  /** From now on it counts as downloaded. False when one of its parts isn't there. */
  async keep(episode: Kept): Promise<boolean> {
    return this.run('readwrite', async (stores) => {
      if (!(await this.isWhole(stores.files, episode))) return false
      await answerTo(stores.episodes.put(episode, [this.personId, episode.id]))
      return true
    })
  }

  /** Whether all of its parts are still there. Browsers may throw files away. */
  whole(episode: Kept): Promise<boolean> {
    return this.run('readonly', (stores) => this.isWhole(stores.files, episode))
  }

  /** Changes what is written about it, if it is there. */
  async change(episodeId: string, change: (episode: Kept) => Kept): Promise<void> {
    await this.run('readwrite', async (stores) => {
      const key = [this.personId, episodeId]
      const now: Kept | undefined = await answerTo(stores.episodes.get(key))
      if (now) await answerTo(stores.episodes.put(change(now), key))
    })
  }

  async remove(episodeId: string): Promise<void> {
    await this.run('readwrite', async (stores) => {
      await answerTo(stores.episodes.delete([this.personId, episodeId]))
      await answerTo(stores.files.delete(within(this.personId, episodeId)))
    })
  }

  /** Files that a download left behind when its page was closed. Only while nothing is being downloaded. */
  async sweep(): Promise<void> {
    await this.run('readwrite', async (stores) => {
      const kept = new Set((await answerTo(stores.episodes.getAllKeys())).map((key) => String((key as string[])[1])))
      for (const key of await answerTo(stores.files.getAllKeys()))
        if (!kept.has((key as string[])[1]!)) await answerTo(stores.files.delete(key))
    })
  }

  /** What belongs to other people who used this device. */
  async removeOthers(): Promise<void> {
    await this.run('readwrite', async (stores) => {
      for (const store of [stores.episodes, stores.files])
        for (const key of await answerTo(store.getAllKeys()))
          if ((key as string[])[0] !== this.personId) await answerTo(store.delete(key))
    })
  }

  /** Everything, of everyone. */
  async clear(): Promise<void> {
    await this.run('readwrite', async (stores) => {
      await answerTo(stores.episodes.clear())
      await answerTo(stores.files.clear())
    })
  }

  private async isWhole(files: IDBObjectStore, { id, parts }: Kept): Promise<boolean> {
    for (const { index, bytes } of parts) {
      const file: Blob | undefined = await answerTo(files.get([this.personId, id, partFile(index)]))
      if (file?.size !== bytes) return false
    }
    return true
  }

  private async run<T>(
    mode: IDBTransactionMode,
    work: (stores: { episodes: IDBObjectStore; files: IDBObjectStore }) => Promise<T>,
  ): Promise<T> {
    const database = await (this.database ??= this.open())
    const transaction = database.transaction([EPISODES, FILES], mode)
    const finished = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error)
    })
    const [result] = await Promise.all([
      work({ episodes: transaction.objectStore(EPISODES), files: transaction.objectStore(FILES) }),
      finished,
    ])
    return result
  }

  private async open(): Promise<IDBDatabase> {
    try {
      const request = indexedDB.open(NAME, 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore(EPISODES)
        request.result.createObjectStore(FILES)
      }
      const database = await answerTo(request)
      const lost = () => void (this.database = undefined)
      // The browser closes it when someone clears the data of the site.
      database.onclose = lost
      database.onversionchange = () => {
        database.close()
        lost()
      }
      return database
    } catch (error) {
      this.database = undefined
      throw error
    }
  }
}
