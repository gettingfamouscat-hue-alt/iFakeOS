import { useState, useEffect, useRef } from 'react'
import {
  ArrowDownCircle,
  ArrowDownToLine,
  ArrowUpCircle,
  BatteryFull,
  BadgeCheck,
  Box,
  ChevronRight,
  CirclePlus,
  Info,
  File,
  FileArchive,
  Folder,
  HardDrive,
  House,
  Layers,
  Package,
  PackageOpen,
  Plus,
  Palette,
  RefreshCw,
  Search,
  Smartphone,
  Star,
} from 'lucide-react'
import { Icon } from './Icon'
import { canOpen, isArm64, isLegacy, isModify, onPhone, webVersion } from './common'
import { CatalogSearch, CatalogSources } from './Catalog'
import { studioFor, StudioIcon, StudioShelf } from './StudioRegistry'
import {
  Empty,
  Filter,
  Row,
  Toggle,
  bytes,
  useSaved,
  errorText,
  type AppProps,
  type Manifest,
  type Packages,
} from './common'
import './packages.css'

export function PackageIcon({ item, size = 45 }: { item: Manifest; size?: number }) {
  const spec = studioFor(item)
  if (spec) return <StudioIcon spec={spec} size={size} />
  const battery = item.type === 'deb' && item.id === 'com.dpkg.arkrome'
  return (
    <span
      className={'pkgIcon ' + item.type + (battery ? ' batteryIcon' : '')}
      style={{ width: size, height: size, borderRadius: size * 0.224 }}
    >
      {item.icon ? (
        <img src={item.icon} draggable={false} />
      ) : battery ? (
        <BatteryFull size={size * 0.64} />
      ) : item.type === 'deb' ? (
        <Package size={size * 0.64} />
      ) : (
        <Box size={size * 0.63} />
      )}
    </span>
  )
}
function unavailable(item: Manifest) {
  const min = item.native?.minOS || item.minOS
  if (onPhone) return 'The iPhone version of iFakeOS can store this app and inspect its files.'
  if (item.native?.status === 'protected')
    return 'This executable is protected. iFakeOS can only store the package and inspect its files.'
  if (item.arm64?.reason) return item.arm64.reason
  if (item.native?.status === 'modern')
    return (
      'This app uses ' +
      item.native.cpu.toUpperCase() +
      (min ? ' and requires iOS ' + min + ' or later' : '') +
      '. Its executable is outside the supported iOS runtimes.'
    )
  return (
    'This package' +
    (min ? ' requires iOS ' + min + ' or later and' : '') +
    ' has no supported interface for iFakeOS. You can inspect its files here.'
  )
}
function Installed({ items, preview, open }: Pick<Packages, 'items' | 'preview'> & Pick<AppProps, 'open'>) {
  return (
    <div className="section pkgList">
      {items.map((p) => (
        <div key={p.id} className="installedRow">
          <button
            className="packageRow"
            onClick={() =>
              studioFor(p) || canOpen(p) || webVersion(p) ? open('package:' + p.id) : preview(p)
            }
          >
            <PackageIcon item={p} />
            <div>
              <strong>{p.name}</strong>
              <small>
                {p.version} · {bytes(p.size)}
                {p.type === 'ipa' &&
                  ' · ' +
                    (isModify(p)
                      ? 'Built-in port'
                      : isArm64(p)
                        ? 'ARM64 · UIKit'
                        : isLegacy(p)
                          ? 'touchHLE'
                          : p.webApp
                            ? 'Web app'
                            : webVersion(p)
                              ? 'Safari'
                              : 'Archive only')}
              </small>
            </div>
            {studioFor(p) ? (
              <span className="getPill">Settings</span>
            ) : canOpen(p) || webVersion(p) ? (
              <span className="getPill">{canOpen(p) ? 'Open' : 'Web'}</span>
            ) : (
              <>
                <em>{p.type.toUpperCase()}</em>
                <ChevronRight size={16} />
              </>
            )}
          </button>
          {(studioFor(p) || canOpen(p) || webVersion(p)) && (
            <button className="installedInfo" aria-label={'Manage ' + p.name} onClick={() => preview(p)}>
              <Info size={22} />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
function Downloads({ downloads, importDownload }: Pick<Packages, 'downloads' | 'importDownload'>) {
  return (
    <>
      {downloads.length > 0 && (
        <>
          <p className="cap">Safari downloads this session</p>
          <div className="section">
            {downloads.map((d, i) => (
              <Row
                key={i}
                title={d.name}
                downloadToken={d.token ?? undefined}
                icon={<ArrowDownToLine size={21} />}
                onClick={d.token ? () => importDownload(d.token!) : undefined}
                detail={d.token ? 'Install' : 'Saved'}
              />
            ))}
          </div>
        </>
      )}
    </>
  )
}
type LibraryProps = AppProps & Packages & { online: boolean; getPackage: (key: string) => void }

export function AppStore({ items, open, preview, active, pick, online, getPackage }: LibraryProps) {
  const [discover, setDiscover] = useState(false)
  const [q, search] = useState('')
  const [featured, setFeatured] = useState('')
  const [sample, setSample] = useState('')
  const [modern, setModern] = useState('')
  const apps = items.filter((p) => p.type === 'ipa')
  const hue = apps.find((p) => p.id === 'example.ifakeos.hue')
  const counter = apps.some((p) => p.id === 'app.ifakeos.counter')
  const rally = apps.some((p) => p.id === 'app.ifakeos.rally')
  useEffect(() => {
    if (!active || (counter && rally) || onPhone) return
    let disposed = false
    window.device
      .searchPackages('', 'Bundled', 0)
      .then((data) => {
        if (!disposed) {
          setSample(data.items.find((p) => p.id === 'app.ifakeos.counter' && p.available)?.key || '')
          setModern(data.items.find((p) => p.id === 'app.ifakeos.rally' && p.available)?.key || '')
        }
      })
      .catch(() => {})
    return () => {
      disposed = true
    }
  }, [active, counter, rally])
  const found = apps.filter((p) =>
    [p.name, p.id, p.fileName, p.author].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  )
  const ready = found.filter((p) => canOpen(p) || webVersion(p))
  const archived = found.filter((p) => !canOpen(p) && !webVersion(p))
  useEffect(() => {
    if (!active || hue) return
    let stale = false
    window.device
      .searchPackages('Hue', 'Bundled', 0)
      .then((data) => {
        const example = data.items.find((p) => p.id === 'example.ifakeos.hue' && p.available)
        if (!stale) setFeatured(example?.key || '')
      })
      .catch(() => {
        if (!stale) setFeatured('')
      })
    return () => {
      stale = true
    }
  }, [active, hue])
  function selectTab(next: boolean) {
    search('')
    setDiscover(next)
  }
  const library = (
    <>
      {ready.length > 0 && (
        <>
          <h2>Ready to Open</h2>
          <Installed items={ready} preview={preview} open={open} />
        </>
      )}
      {archived.length > 0 && (
        <>
          <h2>Requires iOS</h2>
          <Installed items={archived} preview={preview} open={open} />
          <p className="foot">
            {onPhone
              ? 'iFakeOS can inspect these native apps but cannot run their code.'
              : 'These archives contain native iPhone apps. Select one to link its official web version, if available.'}
          </p>
        </>
      )}
    </>
  )
  return (
    <div className="pkgApp screen appStore">
      <div className="pkgBody scroll" key={String(discover)}>
        <div className="pkgTitle">
          <h1>{discover ? 'Search' : 'App Store'}</h1>
          <button aria-label="Import package" onClick={pick}>
            <CirclePlus size={27} />
          </button>
        </div>
        {discover ? (
          <CatalogSearch
            appsOnly
            active={active}
            online={online}
            source=""
            setSource={() => {}}
            q={q}
            search={search}
            filter="IPA"
            show={() => {}}
            found={found}
            hasDownloads={false}
            pick={pick}
            getPackage={getPackage}
          >
            {library}
          </CatalogSearch>
        ) : (
          <>
            {!rally && modern && (
              <button className="rallyOffer" onClick={() => getPackage(modern)}>
                <span className="rallyCourt" aria-hidden="true">
                  <i />
                  <i />
                  <b />
                </span>
                <span className="rallyCopy">
                  <small>ARM64 · iOS 14</small>
                  <strong>Rally</strong>Keep score. First to seven.
                </span>
                <b className="getPill">Get</b>
              </button>
            )}
            {!counter && sample && (
              <button className="counterOffer" onClick={() => getPackage(sample)}>
                <span className="counterMark">+1</span>
                <span>
                  <strong>Counter</strong>Run a native iPhone OS 3 app
                </span>
                <b className="getPill">Get</b>
              </button>
            )}
            {!hue && featured && (
              <button className="hueFeature" onClick={() => getPackage(featured)}>
                <Palette size={42} />
                <span>
                  <small>INCLUDED WITH IFAKEOS</small>
                  <strong>Hue</strong>Make your own color palettes
                </span>
                <b className="getPill">Get</b>
              </button>
            )}
            {library}
            <h2>On This Device</h2>
            <div className="section">
              <Row icon={<ArrowDownCircle />} title="Import Package" detail=".ipa or .deb" onClick={pick} />
              <Row icon={<Search />} title="Browse Apps" onClick={() => selectTab(true)} />
            </div>
            <p className="foot">This local library shares your apps with Sileo, Zebra and Files.</p>
          </>
        )}
      </div>
      <div className="tabbar">
        <button className={!discover ? 'selected' : ''} onClick={() => selectTab(false)}>
          <Smartphone size={24} />
          My Apps
        </button>
        <button className={discover ? 'selected' : ''} onClick={() => selectTab(true)}>
          <Search size={24} />
          Search
        </button>
      </div>
    </div>
  )
}

export function Manager({
  id,
  active,
  open,
  items,
  pick,
  preview,
  downloads,
  importDownload,
  online,
  getPackage,
}: LibraryProps) {
  const [tab, select] = useState(0)
  const [source, setSource] = useState('')
  const [q, search] = useState('')
  const [filter, show] = useState('All')
  const [sort, order] = useState(false)
  const zebra = id === 'zebra',
    files = id === 'files'
  const tabs = files
    ? ['Browse', 'Recents', 'Search']
    : [zebra ? 'Home' : 'Featured', 'Sources', zebra ? 'Changes' : 'New', 'Packages', 'Search']
  const icons = files
    ? [Folder, ArrowDownCircle, Search]
    : [zebra ? House : Star, Layers, ArrowUpCircle, Package, Search]
  const found = items.filter(
    (v) =>
      (filter === 'All' || filter === v.type.toUpperCase()) &&
      [v.name, v.id, v.description, v.fileName, v.author]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  if (sort) found.sort((a, b) => a.name.localeCompare(b.name))
  const go = (i: number, f = 'All') => {
    select(i)
    search('')
    show(f)
    order(false)
    setSource('')
  }
  const browseSource = (name: string) => {
    go(4)
    setSource(name)
  }
  const matches = downloads.filter(
    (d) =>
      d.token &&
      (filter === 'All' || d.name.toLowerCase().endsWith('.' + filter.toLowerCase())) &&
      d.name.toLowerCase().includes(q.trim().toLowerCase()),
  )
  const recent = tab === (files ? 1 : 2)
  const latest = items.slice(0, 3)
  const header = (
    <div className="pkgTitle">
      <h1>{tabs[tab]}</h1>
      <button aria-label="Install package" onClick={pick}>
        <CirclePlus size={27} />
      </button>
    </div>
  )
  const sources = (
    <div className="section">
      <Row
        icon={<HardDrive />}
        title="On My iPhone"
        detail={items.length}
        onClick={() => go(files ? 1 : 3)}
      />
      <Row
        icon={<Icon id="cert" size={28} />}
        title="NexSideloading"
        detail="Cert Hub"
        onClick={() => open('cert')}
      />
      <Row icon={<Icon id="safari" size={28} />} title="Safari" onClick={() => open('safari')} />
    </div>
  )
  return (
    <div className={'pkgApp screen ' + (id === 'sileo' ? 'sileo' : '')}>
      <div className="pkgBody scroll" key={tab}>
        {header}
        {tab === 0 && files && (
          <>
            <Filter value={q} set={search} />
            {q ? (
              found.length ? (
                <Installed items={found} preview={preview} open={open} />
              ) : (
                <Empty icon={<Search />} title="No Results" />
              )
            ) : (
              <>
                <h2>Locations</h2>
                <div className="section">
                  <Row icon={<Smartphone />} title="On My iPhone" onClick={() => go(1)} />
                  <Row
                    icon={<Folder fill="#5cc4fc" color="#5cc4fc" />}
                    title="iPhone Apps"
                    detail={items.filter((p) => p.type === 'ipa').length}
                    onClick={() => go(1, 'IPA')}
                  />
                  <Row
                    icon={<Folder fill="#5cc4fc" color="#5cc4fc" />}
                    title="Debian Packages"
                    detail={items.filter((p) => p.type === 'deb').length}
                    onClick={() => go(1, 'DEB')}
                  />
                </div>
                <h2>{onPhone ? 'Files' : 'Windows'}</h2>
                <div className="section">
                  <Row title="Import .ipa or .deb" icon={<FileArchive />} onClick={pick} />
                </div>
                <Downloads {...{ downloads, importDownload }} />
              </>
            )}
          </>
        )}
        {tab === 0 && zebra && (
          <>
            <div className="zebraBanner">
              <Icon id="zebra" size={78} />
              <div>
                <strong>Zebra</strong>
                <p>Package Manager</p>
              </div>
            </div>
            <StudioShelf {...{ items, getPackage, preview, open }} />
            <p className="cap">Package Management</p>
            <div className="section">
              <Row icon={<ArrowDownCircle />} title="Install Package" detail=".deb, .ipa" onClick={pick} />
              <Row
                icon={<Package />}
                title="Installed Packages"
                detail={items.length}
                onClick={() => go(3)}
              />
              <Row icon={<Layers />} title="Sources" onClick={() => go(1)} />
            </div>
            <Downloads {...{ downloads, importDownload }} />
            <p className="cap">Tools</p>
            <div className="section">
              <Row
                icon={<Icon id="cert" size={29} />}
                title="Cert Hub"
                detail="NexSideloading"
                onClick={() => open('cert')}
              />
              <Row icon={<Icon id="files" size={29} />} title="Files" onClick={() => open('files')} />
              <Row icon={<Icon id="sileo" size={29} />} title="Sileo" onClick={() => open('sileo')} />
            </div>
            <p className="foot">
              Drop a local package onto the screen to review it. Zebra and Sileo share the same library.
            </p>
          </>
        )}
        {tab === 0 && !files && !zebra && (
          <>
            <button className="pkgCover" onClick={pick}>
              <span>
                <Icon id="sileo" size={60} />
              </span>
              <div>
                <small>SILEO</small>
                <strong>Install Package</strong>
                <p>Open a .deb or .ipa file</p>
              </div>
              <ArrowDownCircle size={29} />
            </button>
            <StudioShelf {...{ items, getPackage, preview, open }} />
            <h2>Library</h2>
            <div className="section">
              <Row
                icon={
                  <span className="rowIcon" style={{ background: '#0aa8f4' }}>
                    <Box />
                  </span>
                }
                title="Applications"
                detail={items.filter((p) => p.type === 'ipa').length}
                onClick={() => go(3, 'IPA')}
              />
              <Row
                icon={
                  <span className="rowIcon" style={{ background: '#bd8853' }}>
                    <Package />
                  </span>
                }
                title="Debian Packages"
                detail={items.filter((p) => p.type === 'deb').length}
                onClick={() => go(3, 'DEB')}
              />
              <Row
                icon={<Icon id="cert" size={29} />}
                title="NexSideloading"
                detail="Cert Hub"
                onClick={() => open('cert')}
              />
            </div>
            <Downloads {...{ downloads, importDownload }} />
            {latest.length > 0 ? (
              <>
                <h2>Recently Installed</h2>
                <Installed items={latest} preview={preview} open={open} />
              </>
            ) : (
              <>
                <h2>Quick Actions</h2>
                <div className="section">
                  <Row
                    title="Browse Files"
                    icon={<Icon id="files" size={29} />}
                    onClick={() => open('files')}
                  />
                  <Row
                    title="Open Safari"
                    icon={<Icon id="safari" size={29} />}
                    onClick={() => open('safari')}
                  />
                </div>
              </>
            )}
            <p className="foot">
              Sileo and Zebra share this simulator’s package library. You can also drop a file onto the
              screen.
            </p>
          </>
        )}
        {tab === 1 && !files && (
          <>
            <CatalogSources active={active} online={online} browse={browseSource} />
            <h2>Locations</h2>
            {sources}
            <h2>Import</h2>
            <div className="section">
              <Row title="Choose Package" onClick={pick} icon={<Plus />} />
            </div>
            <Downloads {...{ downloads, importDownload }} />
            <p className="foot">Choose a local archive to review it. Packages stay on this device.</p>
          </>
        )}
        {!files && tab === 4 && (
          <CatalogSearch
            {...{
              active,
              online,
              source,
              setSource,
              q,
              search,
              filter,
              show,
              found,
              pick,
              getPackage,
            }}
            hasDownloads={matches.length > 0}
          >
            {found.length > 0 && (
              <>
                <p className="cap">Installed</p>
                <Installed items={found} preview={preview} open={open} />
              </>
            )}
            <Downloads downloads={matches} importDownload={importDownload} />
          </CatalogSearch>
        )}
        {((tab >= 2 && tab !== 4) || (files && tab === 1)) && (
          <>
            {recent ? (
              <p className="foot">Newest installations first</p>
            ) : (
              <>
                <Filter
                  focus={tab === tabs.length - 1}
                  value={q}
                  set={search}
                  placeholder="Name or identifier"
                />
                <div className="segments">
                  {['All', 'IPA', 'DEB'].map((x) => (
                    <button key={x} onClick={() => show(x)} className={filter === x ? 'chosen' : ''}>
                      {x}
                    </button>
                  ))}
                </div>
              </>
            )}
            {found.length ? (
              <>
                {!recent && (
                  <button className="sort" onClick={() => order(!sort)}>
                    Sort by {sort ? 'name' : 'date'} ⌄
                  </button>
                )}
                <Installed items={found} preview={preview} open={open} />
              </>
            ) : (
              <>
                <Empty
                  icon={<PackageOpen size={56} />}
                  title={items.length ? 'No Results' : 'No Packages'}
                  body={items.length ? 'Try another search or filter.' : 'Installed files will appear here.'}
                />
                <button className="primary" onClick={pick}>
                  Choose Package
                </button>
              </>
            )}
            {recent && <Downloads {...{ downloads, importDownload }} />}
          </>
        )}
      </div>
      <div className="tabbar">
        {tabs.map((t, i) => {
          const Symbol = icons[i]
          return (
            <button key={t} onClick={() => go(i)} className={i === tab ? 'selected' : ''}>
              <Symbol size={24} fill={i === tab && i === 0 ? 'currentColor' : 'none'} />
              {t}
            </button>
          )
        })}
      </div>
    </div>
  )
}

type Cert = { name: string; status: string; valid_to: string }
export function CertHub({ open, pick, active, online }: AppProps & Packages & { online: boolean }) {
  const [certs, set] = useSaved<Cert[]>('certs', [])
  const [stamp, updated] = useSaved('certStamp', 0)
  const [msg, report] = useState('')
  const [q, search] = useState('')
  const [filter, choose] = useState('All')
  async function refresh() {
    report('Refreshing…')
    try {
      const result: Cert[] = await window.device.data('certs')
      set(result)
      updated(Date.now())
      report('')
    } catch {
      report('Couldn’t refresh. Check your connection.')
    }
  }
  useEffect(() => {
    if (active && Date.now() - stamp > 300000) void refresh()
  }, [active, online])
  const records = certs.filter(
    (c) =>
      c.name.toLowerCase().includes(q.toLowerCase()) &&
      (filter === 'All' || c.status.toLowerCase().includes(filter.toLowerCase())),
  )
  return (
    <div className="screen pkgBody certHub scroll">
      <div className="pkgTitle">
        <h1>Cert Hub</h1>
        <button aria-label="Refresh certificates" onClick={refresh}>
          <RefreshCw size={22} />
        </button>
      </div>
      <div className="certHead">
        <Icon id="cert" size={56} />
        <div>
          <strong>NexSideloading</strong>
          <p>Public certificate status</p>
        </div>
      </div>
      <div className="section">
        <Row title="Install Local Package" icon={<FileArchive />} onClick={pick} />
        <Row title="View Installed" icon={<Package />} onClick={() => open('files')} />
      </div>
      <h2>Certificates</h2>
      <Filter value={q} set={search} />
      <div className="segments">
        {['All', 'Signed', 'Revoked'].map((x) => (
          <button key={x} className={filter === x ? 'chosen' : ''} onClick={() => choose(x)}>
            {x}
          </button>
        ))}
      </div>
      <p className="foot">{msg || (stamp ? 'Updated ' + new Date(stamp).toLocaleString() : '')}</p>
      {!records.length && !msg && <Empty icon={<BadgeCheck />} title="No Results" />}
      <div className="section">
        {records.map((c, i) => (
          <div className="certRow" key={i}>
            <BadgeCheck size={25} color={/signed/i.test(c.status) ? '#30c866' : '#ff453a'} />
            <div>
              {c.name}
              <small>
                {c.status.replace(/[^a-z ]/gi, '').trim()} · Expires{' '}
                {new Date(c.valid_to).toLocaleDateString()}
              </small>
            </div>
          </div>
        ))}
      </div>
      <p className="foot">
        Reported by NexSideloading. This read-only list doesn’t import keys, grant trust, or sign apps.
      </p>
    </div>
  )
}

export type Preview =
  Manifest | 'checking' | 'fetching' | { error: string } | { unsupported: Manifest } | null
export function WebInterface({ item, active }: { item: Manifest; active: boolean }) {
  const frame = useRef<HTMLDivElement>(null)
  const [error, report] = useState('')
  useEffect(() => {
    if (!active) return
    let stale = false
    report('')
    const place = () => {
      const r = frame.current?.getBoundingClientRect()
      if (r && !stale) void window.device.bundle('place', [r.left, r.top, r.width, r.height])
    }
    const resize = () => requestAnimationFrame(place)
    const settled = new Promise((resolve) => setTimeout(resolve, 275))
    void Promise.all([window.device.bundle('open', item.sha256), settled])
      .then(() => {
        if (stale) return
        place()
        window.addEventListener('resize', resize)
      })
      .catch((e) => {
        if (!stale) report(errorText(e))
      })
    return () => {
      stale = true
      window.removeEventListener('resize', resize)
      void window.device.bundle('close')
    }
  }, [item.sha256, active])
  return (
    <section className="screen bundlePreview">
      <div ref={frame} className="bundleFrame">
        <Empty
          title={error ? 'Can’t Open Web App' : item.name}
          body={error}
          icon={<PackageIcon item={item} size={78} />}
        />
      </div>
    </section>
  )
}
function WebsiteLink({ item, finish }: { item: Manifest; finish: () => void }) {
  const original = webVersion(item)
  const [text, edit] = useState(original)
  const [error, report] = useState('')
  function save() {
    try {
      const url = new URL(text.trim())
      if (url.protocol !== 'https:' || url.username || url.password) throw Error()
      localStorage.setItem('site.' + item.sha256, url.href)
      finish()
    } catch {
      report('Enter an HTTPS address without a username or password.')
    }
  }
  return (
    <div className="websiteLink section">
      <b>Link Web Version</b>
      <p>
        If this app has an official website, enter its address. Tapping the icon will open that site in
        Safari.
      </p>
      <input
        aria-label="Website address"
        type="url"
        maxLength={2048}
        value={text}
        onChange={(e) => {
          edit(e.target.value)
          report('')
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save()
        }}
        placeholder="https://example.com"
        spellCheck={false}
      />
      {error && (
        <p className="red" role="alert">
          {error}
        </p>
      )}
      <button onClick={save} disabled={!text.trim()}>
        Save &amp; Open
      </button>
      {original && (
        <button
          className="red"
          onClick={() => {
            localStorage.removeItem('site.' + item.sha256)
            edit('')
            report('')
          }}
        >
          Unlink
        </button>
      )}
    </div>
  )
}
export function PackageSheet({
  state,
  tweaksAvailable,
  openSettings,
  close,
  items,
  update,
  notify,
  theme,
  setTheme,
  showDetails,
  launchApp,
  percent,
  setPercent,
}: {
  tweaksAvailable: boolean
  openSettings: () => void
  showDetails: (p: Manifest) => void
  launchApp: (p: Manifest) => void
  percent: boolean
  setPercent: (v: boolean) => void
  theme: string
  setTheme: (id: string) => void
  state: Preview
  close: () => void
  items: Manifest[]
  update: (v: Manifest[]) => void
  notify: AppProps['notify']
}) {
  const [enable, toggle] = useState(false)
  const [usePercentage, setUsePercentage] = useState(percent)
  const [pending, busy] = useState('')
  const [confirm, ask] = useState(false)
  const [files, browse] = useState(false)
  const [q, search] = useState('')
  const [error, report] = useState('')
  const [linking, link] = useState(false)
  if (!state) return null
  if (typeof state === 'object' && 'unsupported' in state) {
    const p = state.unsupported
    return (
      <div className="shade nativeNotice" onClick={close}>
        <section role="alertdialog" aria-label="Native iPhone app" onClick={(e) => e.stopPropagation()}>
          <PackageIcon item={p} size={55} />
          <h3>“{p.name}” is a native iPhone app</h3>
          <p>{unavailable(p)}</p>
          {!onPhone &&
            (linking ? (
              <WebsiteLink item={p} finish={() => launchApp(p)} />
            ) : (
              <button onClick={() => link(true)}>Link Web Version</button>
            ))}
          <button onClick={() => showDetails(p)}>Manage Package</button>
          <button onClick={close}>OK</button>
        </section>
      </div>
    )
  }
  const item = typeof state === 'object' && 'id' in state ? state : null
  const installed = !!item?.installedAt,
    replace = items.some((p) => p.id === item?.id)
  const themeImages = Object.values(item?.themeIcons || {})
  const battery = item?.type === 'deb' && item.id === 'com.dpkg.arkrome'
  const studio = studioFor(item)
  const needsManager = !tweaksAvailable && item?.type === 'deb'
  async function action() {
    if (!item || pending || needsManager) return
    if (installed && !confirm) return ask(true)
    busy(installed ? 'Removing…' : 'Installing…')
    try {
      if (installed) await window.device.remove(item.id)
      else await window.device.install(item.sha256)
      const current = await window.device.list()
      if (!installed && enable && themeImages.length) setTheme(item.sha256)
      else if (theme && !current.some((p) => p.sha256 === theme)) setTheme('')
      if (!installed && battery && usePercentage !== percent) setPercent(usePercentage)
      update(current)
      notify(
        item.name +
          (installed ? ' removed' : studio ? ' installed · Settings → Tweaks' : ' installed in iFakeOS'),
      )
      close()
    } catch (e) {
      busy('')
      report(errorText(e))
    }
  }
  const rows = item
    ? [
        ['Identifier', item.id],
        ['Version', item.version],
        ['Format', item.type.toUpperCase()],
        ['Size', bytes(item.size)],
        ['Developer', item.author],
        ['Architecture', item.native?.cpu || item.architecture],
        ['Minimum iOS', item.native?.minOS || item.minOS],
        ['Frameworks', item.arm64?.frameworks.slice(0, 3).join(', ') || ''],
        ['Installed', item.installedAt ? new Date(item.installedAt).toLocaleString() : ''],
      ]
    : []
  return (
    <div className="shade" onClick={() => !pending && close()}>
      <section className="sheet pkgSheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheetBar">
          <button onClick={() => (files ? browse(false) : close())} disabled={!!pending}>
            {files ? 'Back' : 'Done'}
          </button>
          <b>{files ? 'Files' : installed ? 'Package Details' : 'Review Package'}</b>
          <span />
        </div>
        {typeof state === 'string' ? (
          <Empty
            icon={<FileArchive size={50} />}
            title={state === 'fetching' ? 'Preparing package…' : 'Reading package…'}
          />
        ) : 'error' in state ? (
          <Empty icon={<File size={44} />} title="Can’t Open Package" body={state.error} />
        ) : (
          item && (
            <>
              {!files ? (
                <div className="scroll pkgDetails">
                  <div className="pkgSummary">
                    <PackageIcon item={item} size={66} />
                    <div>
                      <h2>{item.name}</h2>
                      <small>
                        {item.fileName === item.sha256 + '.' + item.type
                          ? item.type.toUpperCase() + ' · ' + item.version + ' · ' + bytes(item.size)
                          : item.fileName}
                      </small>
                    </div>
                  </div>
                  {studio && installed && !needsManager && (
                    <button className="primary" onClick={() => launchApp(item)}>
                      Open in Settings
                    </button>
                  )}
                  {battery && !needsManager && (
                    <div className="themeOptions">
                      <Row
                        title="Battery Percentage"
                        detail={
                          <Toggle
                            label="Battery Percentage"
                            on={installed ? percent : usePercentage}
                            change={installed ? setPercent : setUsePercentage}
                          />
                        }
                      />
                      <p className="foot">
                        Use the simulator’s battery setting to show the percentage. The native tweak stays
                        inactive.
                      </p>
                    </div>
                  )}
                  {themeImages.length > 0 && !needsManager && (
                    <div className="themeOptions">
                      <div className="themeIcons">
                        {themeImages.slice(0, 6).map((url, i) => (
                          <img key={i} src={url} />
                        ))}
                      </div>
                      <Row
                        title={installed ? 'Use Icon Theme' : 'Apply After Install'}
                        detail={
                          <Toggle
                            label="Apply Theme"
                            on={installed ? theme === item.sha256 : enable}
                            change={(v) => (installed ? setTheme(v ? item.sha256 : '') : toggle(v))}
                          />
                        }
                      />
                    </div>
                  )}
                  {canOpen(item) && (
                    <div className="bundleNote">
                      {installed && (
                        <button className="primary" onClick={() => launchApp(item)}>
                          Open App
                        </button>
                      )}
                      <p className="foot">
                        {isModify(item)
                          ? 'Opens the built-in m0d1fy port. Layout and Lock Screen effects apply only to iFakeOS.'
                          : isArm64(item)
                            ? 'Runs the app’s ARM64 code locally with experimental UIKit support. Some features may be unavailable.'
                            : isLegacy(item)
                              ? 'Open with touchHLE to run the original 32-bit app locally. Some iPhone features are unavailable.'
                              : 'Opens from the Home Screen using its bundled web interface. Native features and network requests are unavailable.'}
                      </p>
                    </div>
                  )}
                  {item.type === 'ipa' && !canOpen(item) && <p className="compatNote">{unavailable(item)}</p>}
                  {item.type === 'ipa' && !canOpen(item) && installed && !onPhone && (
                    <WebsiteLink item={item} finish={() => launchApp(item)} />
                  )}
                  {item.description && <p className="description">{item.description}</p>}
                  <div className="section">
                    {rows
                      .filter(([, v]) => v)
                      .map(([k, v]) => (
                        <Row key={k} title={k} detail={v} />
                      ))}
                    <Row
                      title="Files"
                      detail={item.fileCount.toLocaleString()}
                      onClick={() => browse(true)}
                    />
                  </div>
                  <p className="foot">
                    SHA-256
                    <br />
                    <span className="digest">{item.sha256}</span>
                  </p>
                  {replace && !installed && <p className="foot">This will replace the existing copy.</p>}
                </div>
              ) : (
                <div className="scroll pkgDetails">
                  <Filter value={q} set={search} placeholder="Find a file" />
                  {item.fileCount > item.files.length && (
                    <p className="foot">Showing the first {item.files.length} files.</p>
                  )}
                  <div className="section">
                    {item.files
                      .filter((s) => s.toLowerCase().includes(q.toLowerCase()))
                      .map((s, i) => (
                        <div className="filePath" key={i}>
                          <File size={16} />
                          {s}
                        </div>
                      ))}
                  </div>
                </div>
              )}
              {!files && needsManager && (
                <div className="pkgAction">
                  <p className="foot">Turn on Tweaks in Settings to install Debian packages in iFakeOS.</p>
                  <button className="primary" onClick={openSettings}>
                    Open Settings
                  </button>
                </div>
              )}
              {!files && !needsManager && (
                <div className="pkgAction">
                  {!installed && (
                    <p className="foot">
                      {studio
                        ? 'Adds a menu in Settings → Tweaks. Changes apply only inside iFakeOS.'
                        : isModify(item)
                          ? 'Includes a compatible simulation. No system settings will change.'
                          : item.type === 'ipa' && !canOpen(item)
                            ? 'Archive only. This app can’t run inside iFakeOS.'
                            : isLegacy(item) || isArm64(item)
                              ? 'Only run IPAs you trust. Opening this app runs its code in an emulator.'
                              : item.webApp
                                ? 'Only install web apps you trust. Opening them runs their local JavaScript.'
                                : 'Installs inside iFakeOS. Native tweaks and install scripts can’t run here.'}
                    </p>
                  )}
                  {error && <p className="foot red">{error}</p>}
                  <button
                    className={'primary ' + (installed ? 'destructive' : '')}
                    disabled={!!pending}
                    onClick={action}
                  >
                    {pending ||
                      (installed
                        ? confirm
                          ? 'Confirm Removal'
                          : 'Remove Package'
                        : replace
                          ? 'Replace Package'
                          : 'Install')}
                  </button>
                </div>
              )}
            </>
          )
        )}
      </section>
    </div>
  )
}
