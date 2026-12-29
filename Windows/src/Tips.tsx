import { ArrowUpRight, ChevronRight } from 'lucide-react'
import type { AppProps } from './common'
import { Icon } from './Icon'

export function Tips({ open, pick }: Pick<AppProps, 'open'> & { pick: () => void }) {
  return (
    <div className="screen scroll tipsApp">
      <h1>Tips</h1>
      <section>
        <Icon id="appstore" size={54} />
        <h2>Try an iPhone app</h2>
        <p>
          In App Store, choose Rally, tap Get, then Install. Open Rally from Home to play a match. Its ARM64
          code runs locally.
        </p>
        <button onClick={() => open('appstore')}>
          Open App Store <ArrowUpRight size={17} />
        </button>
      </section>
      <section>
        <h2>Bring your own IPA</h2>
        <p>
          Drag a file onto the phone to check its compatibility. Only open apps you trust. Some early 32-bit
          apps run in touchHLE. The experimental ARM64 runtime supports a limited set of Objective-C apps
          using UIKit. SwiftUI and protected apps require iOS.
        </p>
        <button onClick={pick}>
          Choose a file <ChevronRight size={17} />
        </button>
      </section>
      <section>
        <h2>Customize iFakeOS</h2>
        <p>
          Turn on Tweaks in Settings to add Sileo and Zebra. Turning it off restores the standard layout and
          keeps your preferences.
        </p>
        <button onClick={() => open('settings')}>
          Open Settings <ArrowUpRight size={17} />
        </button>
      </section>
    </div>
  )
}
