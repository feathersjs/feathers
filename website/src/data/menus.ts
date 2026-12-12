import guides from '../../content/menus/guides.json'
import api from '../../content/menus/api.json'
import help from '../../content/menus/help.json'

export interface MenuItem {
  title: string
  path?: string
  stem?: string
  icon?: string
  iconClasses?: string
  noDivider?: boolean
  collapsible?: boolean
  meta?: {
    new?: boolean
  }
  children?: MenuItem[]
}

export interface Menu {
  title: string
  icon?: string
  iconClasses?: string
  items: MenuItem[]
}

export const menus: Record<string, Menu> = {
  guides: guides as Menu,
  api: api as Menu,
  help: help as Menu
}

export function menuNameForPath(pathname: string): string {
  if (pathname.startsWith('/api')) return 'api'
  if (pathname.startsWith('/help')) return 'help'
  return 'guides'
}

export function menuForPath(pathname: string): Menu {
  return menus[menuNameForPath(pathname)] as Menu
}
