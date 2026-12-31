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

export const docsMenu: Menu = api as Menu
export const helpMenu: Menu = help as Menu

/**
 * The Guide and API share one sidebar. Help keeps its own menu.
 */
export function menuForPath(pathname: string): Menu {
  return pathname.startsWith('/help') ? helpMenu : docsMenu
}
