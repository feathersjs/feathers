import api from '../../content/menus/api.json'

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
