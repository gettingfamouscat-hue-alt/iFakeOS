import { useEffect, useState, useRef, type ReactNode } from 'react'
import { onPhone } from './common'
import { studioFor, StudioIcon } from './StudioRegistry'
import { BatteryFull, Box, Layers, Package, Palette, RefreshCw, Search, X } from 'lucide-react'
import {
  Empty,
  Filter,
  Row,
  bytes,
  errorText,
  type CatalogItem,
  type CatalogResult,
  type Manifest,
  type Packages,
} from './common'

function sourceTitle(name: string) {
  return name === 'BigBoss' ? 'BigBoss archive' : name === 'Bundled' ? 'Included with iFakeOS' : name
}

export function CatalogSources({
  active,
  online,
  browse,
}: {
  active: boolean
  online: boolean
  browse: (name: string) => void
}) {
  const [data, setData] = useState<CatalogResult>()
  const [busy, setBusy] = useState(false)
  const [message, report] = useState('')
  useEffect(() => {
    if (!active) return
    let stopped = false
    window.device
      .searchPackages('', 'All', 0)
      .then((result) => {
        if (!stopped) setData(result)
      })
      .catch((e) => report(errorText(e)))
    return () => {
      stopped = true
    }
  }, [active])
  async function refresh() {
    setBusy(true)
    report('')
    try {
      const { failed } = await window.device.refreshPackages()
      setData(await window.device.searchPackages('', 'All', 0))
      report(
        failed.length
          ? 'Couldn’t update ' + failed.join(', ') + '. Showing saved listings where available.'
          : 'Sources updated.',
      )
    } catch (e) {
      report(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="catalogHeading">
        <h2>Package Sources</h2>
        {!onPhone && (
          <button onClick={refresh} disabled={busy || !online}>
            <RefreshCw size={15} className={busy ? 'spinning' : ''} />
            {busy ? 'Updating' : 'Refresh'}
          </button>
        )}
      </div>
      {onPhone && <p className="foot">Offline catalog. Use Files to import packages from your iPhone.</p>}
      <div className="section">
        {data?.sources.map((name) => (
          <Row
            key={name}
            icon={<Layers size={20} />}
            title={sourceTitle(name)}
            detail={name === 'Bundled' ? 'IPA & DEB' : name === 'AltStore' ? 'IPA' : 'DEB'}
            onClick={() => browse(name)}
          />
        ))}
      </div>
      {data && (
        <p className="foot">
          {data.total.toLocaleString()} listings
          {data.updatedAt ? ' · ' + new Date(data.updatedAt).toLocaleString() : ''}
        </p>
      )}
      {(!online || message) && (
        <p className="foot" role="status">
          {!online ? 'Offline. You can search saved listings.' : message}
        </p>
      )}
    </>
  )
}

function CatalogIcon({ item: p }: { item: CatalogItem }) {
  const studio = studioFor(p)
  if (studio) return <StudioIcon spec={studio} size={46} />
  const Icon =
    p.id === 'com.dpkg.arkrome'
      ? BatteryFull
      : p.id === 'example.ifakeos.hue'
        ? Palette
        : p.type === 'ipa'
          ? Box
          : Package
  return (
    <span
      className={
        'pkgIcon listingIcon ' +
        p.type +
        (p.id === 'com.dpkg.arkrome' ? ' batteryIcon' : p.id === 'example.ifakeos.hue' ? ' hueIcon' : '')
      }
    >
      <Icon size={27} />
    </span>
  )
}

type SearchProps = {
  appsOnly?: boolean
  active: boolean
  online: boolean
  source: string
  setSource: (v: string) => void
  q: string
  search: (v: string) => void
  filter: string
  show: (v: string) => void
  found: Manifest[]
  hasDownloads: boolean
  pick: Packages['pick']
  getPackage: (key: string) => void
  children: ReactNode
}

export function CatalogSearch({
  appsOnly = false,
  active,
  online,
  source,
  setSource,
  q,
  search,
  filter,
  show,
  found,
  hasDownloads,
  pick,
  getPackage,
  children,
}: SearchProps) {
  const [result, display] = useState<CatalogResult>()
  const [error, report] = useState('')
  const [selected, choose] = useState<CatalogItem>()
  const [page, move] = useState(0)
  const [refresh, retry] = useState(0)
  const [busy, setBusy] = useState(false)
  const top = useRef<HTMLDivElement>(null)
  const query = q.trim()
  const scope = source || filter
  useEffect(() => {
    if (!active) {
      choose(undefined)
      return
    }
    let stale = false
    setBusy(true)
    report('')
    const timer = setTimeout(
      () => {
        window.device
          .searchPackages(query, scope, page)
          .then((data) => {
            if (stale) return
            display(data)
          })
          .catch((e) => {
            if (!stale) report(errorText(e))
          })
          .finally(() => {
            if (!stale) setBusy(false)
          })
      },
      query ? 85 : 0,
    )
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [active, query, scope, page, refresh])
  function reset() {
    move(0)
    display(undefined)
    top.current?.closest('.pkgBody')?.scrollTo(0, 0)
    retry((n) => n + 1)
  }
  const installed = new Set(found.map((p) => p.id))
  const rows = result?.items.filter((p) => source || !installed.has(p.id)) || []
  const hasLocal = !source && (found.length > 0 || hasDownloads)
  const explore = !source && !query && filter === 'All'
  function review(item: CatalogItem) {
    choose(undefined)
    if (item.available) getPackage(item.key)
    else pick()
  }
  function listing(p: CatalogItem) {
    return (
      <button
        className="packageRow catalogRow"
        key={p.key}
        onClick={() => (p.available ? review(p) : choose(p))}
        onContextMenu={(e) => {
          e.preventDefault()
          e.stopPropagation()
          choose(p)
        }}
      >
        <CatalogIcon item={p} />
        <div>
          <strong>{p.name}</strong>
          <small>
            {sourceTitle(p.source)} · {p.version}
          </small>
          <small>
            {p.type.toUpperCase()}
            {p.section ? ' · ' + p.section : ''}
            {p.size ? ' · ' + bytes(p.size) : ''}
          </small>
        </div>
        <span className="getPill">{p.available ? 'Get' : 'Info'}</span>
      </button>
    )
  }
  const examples = rows.filter((p) => explore && p.bundled)
  const listings = rows.filter((p) => !explore || !p.bundled)
  return (
    <>
      <div ref={top}>
        <Filter
          focus={!source}
          value={q}
          set={(v) => {
            search(v)
            reset()
          }}
          placeholder={appsOnly ? 'Search apps' : 'Name, identifier or category'}
        />
        {source ? (
          <button
            className="sourceFilter"
            onClick={() => {
              setSource('')
              reset()
            }}
          >
            {sourceTitle(source)}
            <X size={15} />
          </button>
        ) : appsOnly ? null : (
          <div className="segments">
            {['All', 'IPA', 'DEB'].map((x) => (
              <button
                key={x}
                onClick={() => {
                  show(x)
                  reset()
                }}
                className={filter === x ? 'chosen' : ''}
              >
                {x}
              </button>
            ))}
          </div>
        )}
      </div>
      {!online && <p className="foot">Offline · Showing saved listings</p>}
      {!source && children}
      {error ? (
        <>
          <p className="foot" role="alert">
            {error}
          </p>
          <button className="sort" onClick={reset}>
            Try Again
          </button>
        </>
      ) : !result ? (
        <p className="foot" role="status">
          Searching…
        </p>
      ) : (
        <>
          {examples.length > 0 && (
            <>
              <p className="cap">Included with iFakeOS</p>
              <div className="section">{examples.map(listing)}</div>
            </>
          )}
          {listings.length > 0 && (
            <>
              <p className="cap" role="status">
                {query
                  ? result.total.toLocaleString() +
                    (result.total === 1 ? ' catalog result' : ' catalog results')
                  : result.total.toLocaleString() + ' packages'}
              </p>
              <div className="section">{listings.map(listing)}</div>
            </>
          )}
          {!rows.length && !hasLocal && result.total === 0 && (
            <>
              <Empty
                icon={<Search size={46} />}
                title="No Results"
                body="Try a different name, identifier or filter."
              />
              <button onClick={pick} className="primary">
                Choose Package
              </button>
            </>
          )}
          {result.total > result.pageSize && (
            <div className="catalogPaging">
              <button
                disabled={busy || page === 0}
                onClick={() => {
                  reset()
                  move(page - 1)
                }}
              >
                Previous
              </button>
              <span>
                {page + 1} of {Math.ceil(result.total / result.pageSize)}
              </span>
              <button
                disabled={busy || (page + 1) * result.pageSize >= result.total}
                onClick={() => {
                  reset()
                  move(page + 1)
                }}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
      {selected && (
        <div className="shade" onClick={() => choose(undefined)}>
          <section
            className="sheet catalogActions"
            role="dialog"
            aria-label={selected.name}
            onClick={(e) => e.stopPropagation()}
          >
            <CatalogIcon item={selected} />
            <h2>{selected.name}</h2>
            <p className="foot">
              {sourceTitle(selected.source)} · {selected.version}
              <br />
              {selected.id}
            </p>
            <p className="foot">
              {selected.available
                ? 'Review the package before you confirm installation in iFakeOS.'
                : 'This listing has no verified download here. You can choose a local file instead.'}
            </p>
            <button className="primary" onClick={() => review(selected)}>
              {selected.available ? 'Install' : 'Choose Package'}
            </button>
            <button className="cancelListing" onClick={() => choose(undefined)}>
              Cancel
            </button>
          </section>
        </div>
      )}
    </>
  )
}
