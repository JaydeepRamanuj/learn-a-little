import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import {
  admin,
  createEpisode,
  createPerson,
  createSeries,
  must,
  parts,
  pendingUpload,
  removePerson,
  type Person,
} from './helpers'

let owner: Person
let second: Person
beforeAll(async () => {
  ;[owner, second] = await Promise.all([createPerson('owner'), createPerson('second')])
})
afterAll(async () => {
  await removePerson(owner)
  await removePerson(second)
})

const pending = async (storageId: string) =>
  must(await admin.from('storage_deletions').select().eq('storage_id', storageId))[0]

describe('create_episode', () => {
  test('works out where each of three parts starts, and the length of the whole', async () => {
    const series = await createSeries(owner)
    const id = await createEpisode(owner, series.id, [600.04, 599.96, 12.345])
    const episode = must(
      await owner.client
        .from('episodes')
        .select('duration_seconds, episode_parts(part_index, start_seconds, duration_seconds)')
        .eq('id', id)
        .order('part_index', { referencedTable: 'episode_parts' })
        .single(),
    )
    expect(episode).toEqual({
      duration_seconds: 1212.345,
      episode_parts: [
        { part_index: 0, start_seconds: 0, duration_seconds: 600.04 },
        { part_index: 1, start_seconds: 600.04, duration_seconds: 599.96 },
        { part_index: 2, start_seconds: 1200, duration_seconds: 12.345 },
      ],
    })
  })

  test('puts each new episode after the ones before it', async () => {
    const series = await createSeries(owner)
    // At the same time, as when several uploads finish together.
    const ids = await Promise.all([1, 2, 3, 4].map(() => createEpisode(owner, series.id)))
    const rows = must(
      await owner.client.from('episodes').select('id, position').eq('series_id', series.id).order('position'),
    )
    expect(rows.map((row) => row.position)).toEqual([0, 1, 2, 3])
    expect(new Set(rows.map((row) => row.id))).toEqual(new Set(ids))
  })

  test('claims every uploaded file, so the daily job leaves them alone', async () => {
    const series = await createSeries(owner)
    const files = await parts(owner.id, [10, 10])
    const poster = await pendingUpload(owner.id)
    must(
      await owner.client.rpc('create_episode', {
        p_series_id: series.id,
        p_title: 'With poster',
        p_kind: 'video',
        p_poster: poster,
        p_parts: files,
      }),
    )
    for (const id of [poster, ...files.map((file) => file.storage_id)]) expect(await pending(id)).toBeUndefined()
  })

  test('saves nothing at all when one part is wrong', async () => {
    const series = await createSeries(owner)
    const [good, bad] = await parts(owner.id, [10, 10])
    for (const wrong of [
      { ...bad!, duration_seconds: 0 },
      { ...bad!, bytes: -1 },
      { ...bad!, storage_id: 'never-uploaded' },
      {},
    ]) {
      const { error } = await owner.client.rpc('create_episode', {
        p_series_id: series.id,
        p_title: 'Broken',
        p_kind: 'video',
        p_parts: [good!, wrong],
      })
      expect(error).not.toBeNull()
    }
    expect(must(await owner.client.from('episodes').select().eq('series_id', series.id))).toEqual([])
    expect(await pending(good!.storage_id)).toBeDefined()
  })

  test('needs at least one part and a title', async () => {
    const series = await createSeries(owner)
    const save = async (p_title: string, p_parts: never) =>
      (await owner.client.rpc('create_episode', { p_series_id: series.id, p_title, p_kind: 'video', p_parts })).error
    expect(await save('No parts', [] as never)).not.toBeNull()
    expect(await save('No list', {} as never)).not.toBeNull()
    expect(await save('  ', (await parts(owner.id, [10])) as never)).not.toBeNull()
  })

  test("refuses to add to someone else's series", async () => {
    const series = await createSeries(owner)
    const { error } = await second.client.rpc('create_episode', {
      p_series_id: series.id,
      p_title: 'Mine now',
      p_kind: 'video',
      p_parts: await parts(second.id, [10]),
    })
    expect(error?.code).toBe('42501')
    expect(must(await admin.from('episodes').select().eq('series_id', series.id))).toEqual([])
  })

  test('works for a script with the secret key, in the name of the series owner', async () => {
    const series = await createSeries(owner)
    const id = must(
      await admin.rpc('create_episode', {
        p_series_id: series.id,
        p_title: 'From the laptop',
        p_kind: 'video',
        p_parts: await parts(owner.id, [10, 10]),
      }),
    )
    const rows = must(await admin.from('episode_parts').select('owner_id').eq('episode_id', id))
    expect(rows).toEqual([{ owner_id: owner.id }, { owner_id: owner.id }])
  })
})

describe('what the caller says about times is not trusted', () => {
  test('a part added directly still gets its real start, and only the next number', async () => {
    const series = await createSeries(owner)
    const id = await createEpisode(owner, series.id, [30])
    const add = async (part_index: number) =>
      owner.client.from('episode_parts').insert({
        episode_id: id,
        part_index,
        start_seconds: 999,
        duration_seconds: 5,
        bytes: 1,
        storage_id: await pendingUpload(owner.id),
      })
    expect((await add(3)).error).not.toBeNull()
    expect((await add(1)).error).toBeNull()
    const part = must(
      await owner.client.from('episode_parts').select().eq('episode_id', id).eq('part_index', 1).single(),
    )
    expect(part.start_seconds).toBe(30)
    expect(must(await owner.client.from('episodes').select().eq('id', id).single()).duration_seconds).toBe(35)
  })

  test("an episode's length can't be written by hand", async () => {
    const series = await createSeries(owner)
    const id = await createEpisode(owner, series.id, [30])
    expect((await owner.client.from('episodes').update({ duration_seconds: 1 }).eq('id', id)).error?.code).toBe('42501')
  })
})

describe('a stored file', () => {
  test("can't be attached by someone who did not upload it", async () => {
    // File ids are visible in playback addresses. Attaching one and deleting the row would delete the file.
    const series = await createSeries(owner)
    const [file] = await parts(owner.id, [10])
    must(
      await owner.client.rpc('create_episode', {
        p_series_id: series.id,
        p_title: 'Mine',
        p_kind: 'video',
        p_parts: [file!],
      }),
    )
    const waiting = await pendingUpload(owner.id)

    const own = await createSeries(second)
    for (const storage_id of [file!.storage_id, waiting]) {
      const taken = await second.client.rpc('create_episode', {
        p_series_id: own.id,
        p_title: 'Stolen',
        p_kind: 'video',
        p_parts: [{ ...file!, storage_id }],
      })
      expect(taken.error).not.toBeNull()
      expect(
        (await second.client.from('series').update({ cover_storage_id: storage_id }).eq('id', own.id)).error,
      ).not.toBeNull()
    }
    expect(await pending(file!.storage_id)).toBeUndefined()
    expect((await pending(waiting))?.owner_id).toBe(owner.id)
  })

  test("can't be attached twice, or after its time ran out", async () => {
    const [one, two] = [await createSeries(owner), await createSeries(owner)]
    const cover = await pendingUpload(owner.id)
    must(await owner.client.from('series').update({ cover_storage_id: cover }).eq('id', one.id).select())
    expect(
      (await owner.client.from('series').update({ cover_storage_id: cover }).eq('id', two.id)).error,
    ).not.toBeNull()
    const late = await pendingUpload(owner.id, new Date(Date.now() - 1000))
    expect((await owner.client.from('series').update({ cover_storage_id: late }).eq('id', two.id)).error).not.toBeNull()
  })

  test('is queued for deletion when it is replaced or taken away, and not when something else changes', async () => {
    const series = await createSeries(owner)
    const [first, next] = [await pendingUpload(owner.id), await pendingUpload(owner.id)]
    const change = async (values: { cover_storage_id?: string | null; title?: string }) =>
      must(await owner.client.from('series').update(values).eq('id', series.id).select())
    await change({ cover_storage_id: first })
    await change({ title: 'Renamed', cover_storage_id: first })
    expect(await pending(first)).toBeUndefined()
    await change({ cover_storage_id: next })
    expect(new Date((await pending(first))!.not_before).getTime()).toBeLessThanOrEqual(Date.now() + 1000)
    expect(await pending(next)).toBeUndefined()
    await change({ cover_storage_id: null })
    expect(await pending(next)).toBeDefined()
  })

  test('is queued when the series it belongs to is deleted, with its parts and posters', async () => {
    const series = await createSeries(owner)
    const files = await parts(owner.id, [10, 10])
    const poster = await pendingUpload(owner.id)
    const cover = await pendingUpload(owner.id)
    must(await owner.client.from('series').update({ cover_storage_id: cover }).eq('id', series.id).select())
    must(
      await owner.client.rpc('create_episode', {
        p_series_id: series.id,
        p_title: 'To delete',
        p_kind: 'video',
        p_poster: poster,
        p_parts: files,
      }),
    )
    must(await owner.client.from('series').delete().eq('id', series.id).select())
    for (const id of [cover, poster, ...files.map((file) => file.storage_id)])
      expect((await pending(id))?.owner_id).toBe(owner.id)
  })

  test('is still queued when the whole account is deleted', async () => {
    const leaving = await createPerson('leaving')
    const series = await createSeries(leaving)
    const [file] = await parts(leaving.id, [10])
    must(
      await leaving.client.rpc('create_episode', {
        p_series_id: series.id,
        p_title: 'Last',
        p_kind: 'video',
        p_parts: [file!],
      }),
    )
    const { error } = await admin.auth.admin.deleteUser(leaving.id)
    expect(error).toBeNull()
    expect(await pending(file!.storage_id)).toBeDefined()
    await admin.from('storage_deletions').delete().eq('owner_id', leaving.id)
  })
})

describe('reordering', () => {
  const order = async (seriesId: string) =>
    must(await owner.client.from('episodes').select('id').eq('series_id', seriesId).order('position')).map(
      (row) => row.id,
    )

  test('episodes take the order given', async () => {
    const series = await createSeries(owner)
    const [a, b, c] = [
      await createEpisode(owner, series.id),
      await createEpisode(owner, series.id),
      await createEpisode(owner, series.id),
    ]
    const { error } = await owner.client.rpc('reorder_episodes', { p_series_id: series.id, p_ids: [c, a, b] })
    expect(error).toBeNull()
    expect(await order(series.id)).toEqual([c, a, b])
  })

  test('a missing, extra or repeated episode is refused and the order stays', async () => {
    const series = await createSeries(owner)
    const other = await createEpisode(owner, (await createSeries(owner)).id)
    const [a, b] = [await createEpisode(owner, series.id), await createEpisode(owner, series.id)]
    for (const p_ids of [[b], [b, a, other], [b, other], [b, b], [b, a, a], [], [b, null as never]]) {
      expect(
        (await owner.client.rpc('reorder_episodes', { p_series_id: series.id, p_ids })).error,
        String(p_ids),
      ).not.toBeNull()
    }
    expect(await order(series.id)).toEqual([a, b])
  })

  test("someone else's episodes can't be reordered", async () => {
    const series = await createSeries(owner)
    const [a, b] = [await createEpisode(owner, series.id), await createEpisode(owner, series.id)]
    expect((await second.client.rpc('reorder_episodes', { p_series_id: series.id, p_ids: [b, a] })).error?.code).toBe(
      '42501',
    )
    expect(await order(series.id)).toEqual([a, b])
  })

  test('series take the order given, and a missing, extra or repeated one is refused', async () => {
    const person = await createPerson('sorter')
    try {
      const [a, b, c] = [await createSeries(person), await createSeries(person), await createSeries(person)].map(
        (row) => row.id,
      ) as [string, string, string]
      const other = await createSeries(owner)
      const current = async () =>
        // Others' series shared with everyone are readable too, by whichever test made them.
        must(await person.client.from('series').select('id').eq('owner_id', person.id).order('position')).map(
          (row) => row.id,
        )
      expect(await current()).toEqual([a, b, c])
      for (const p_ids of [[c, b], [c, b, a, other.id], [c, b, other.id], [c, c, a], [c, b, a, a], [], [randomUUID()]])
        expect((await person.client.rpc('reorder_series', { p_ids })).error, String(p_ids)).not.toBeNull()
      expect(await current()).toEqual([a, b, c])
      expect((await person.client.rpc('reorder_series', { p_ids: [c, a, b] })).error).toBeNull()
      expect(await current()).toEqual([c, a, b])
    } finally {
      await removePerson(person)
    }
  })
})
