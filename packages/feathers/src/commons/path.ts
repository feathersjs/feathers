// Removes all leading and trailing slashes from a path
export function stripSlashes(name: string) {
  let start = 0
  let end = name.length

  while (start < end && name[start] === '/') {
    start++
  }

  while (end > start && name[end - 1] === '/') {
    end--
  }

  return name.slice(start, end)
}
