import type { ReactNode } from 'react'
import {
  ArrowUpRight,
  BriefcaseBusiness,
  ChevronRight,
  LifeBuoy,
  MailOpen,
  LogOut,
  Settings,
  ShieldCheck,
  UserRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { useApp } from '../app'
import { roleLabel } from '../labels'
import { Avatar, Sheet } from '../ui'
import '../styles/account.css'

function AccountLink({
  icon: Icon,
  label,
  action,
}: {
  icon: LucideIcon
  label: string
  action: () => void
}) {
  return (
    <button type="button" className="account-row" onClick={action}>
      <Icon />
      <span>{label}</span>
      <ChevronRight className="account-next" />
    </button>
  )
}

export function AccountMenu({
  onClose,
  onWorkspace,
  onAdmin,
  help,
  memberships,
  children,
}: {
  onClose: () => void
  onWorkspace?: () => void
  onAdmin?: () => void
  help?: boolean
  memberships?: boolean
  children?: ReactNode
}) {
  const { me, db, go, open, logout } = useApp()
  const changeView = onWorkspace ?? onAdmin
  return (
    <Sheet
      title="Akun saya"
      onClose={onClose}
      accountHeader={
        <div className="account-id">
          <Avatar user={me} size={46} />
          <div>
            <strong>{me.name}</strong>
            <span>{onWorkspace ? 'Admin situs' : `${roleLabel(me.role)} di ${db.name}`}</span>
          </div>
        </div>
      }
    >
      <div className="account-menu">
        {changeView && (
          <button type="button" className="btn primary account-row account-switch" onClick={changeView}>
            {onWorkspace ? <BriefcaseBusiness /> : <ShieldCheck />}
            <span>{onWorkspace ? 'Ruang kerja saya' : 'Kembali ke pusat admin'}</span>
            <ArrowUpRight />
          </button>
        )}
        {!onWorkspace && (
          <>
            {memberships && (
              <AccountLink
                icon={MailOpen}
                label="Ruang &amp; undangan"
                action={() => open('memberships')}
              />
            )}
            <AccountLink icon={UserRound} label="Profil saya" action={() => go('profile')} />
            <AccountLink icon={Wrench} label="Alat kerja" action={() => open('operations')} />
            <AccountLink icon={Settings} label="Pengaturan" action={() => go('settings')} />
            {help && (
              <AccountLink
                icon={LifeBuoy}
                label="Bantuan admin situs"
                action={() => open('site-help')}
              />
            )}
            {children}
          </>
        )}
        <div className="account-exit">
          <button type="button" className="account-row" onClick={logout}>
            <LogOut />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    </Sheet>
  )
}
