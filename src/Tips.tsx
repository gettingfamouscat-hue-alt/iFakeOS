import { ArrowUpRight, ChevronRight } from 'lucide-react'
import type { AppProps } from './common'
import { Icon } from './Icon'

export function Tips({ open, pick }: Pick<AppProps, 'open'> & { pick: () => void }) {
  return (
    <div className="screen scroll tipsApp">
      <h1>Tips</h1>
      <section>
        <Icon id="appstore" size={54} />
        <h2>Play a round of Rally</h2>
        <p>
          Open App Store, tap Get beside Rally, then tap Install. Open Rally from the Home Screen and
          tap +1 Home or +1 Away to add a point. First to seven wins.
        </p>
        <button onClick={() => open('appstore')}>
          Open App Store <ArrowUpRight size={17} />
        </button>
      </section>
      <section>
        <h2>Make it yours</h2>
        <p>
          Turn on Tweaks in Settings to add Sileo and Zebra. Install a Studio in either app, then open
          Settings → Customize Tweaks. Switch Tweaks off to restore the standard layout and keep your
          preferences.
        </p>
        <button onClick={() => open('settings')}>
          Open Settings <ArrowUpRight size={17} />
        </button>
      </section>
      <section>
        <h2>Check a package</h2>
        <p>
          Choose an IPA or DEB up to 96 MiB from Files to review its contents. Imports stay inside
          iFakeOS. You can open the bundled demos here, but other native iPhone apps need to be
          installed separately.
        </p>
        <button onClick={pick}>
          Choose from Files <ChevronRight size={17} />
        </button>
      </section>
    </div>
  )
}
