/**
 * Recovery for tabs that outlived a release: when a lazily loaded page cannot be
 * fetched because its chunk was renamed, the page is reloaded once per address so
 * the tab picks up the current build without looping on a genuinely broken chunk.
 */
export class StaleBuild {
  constructor(
    private readonly storage: Storage,
    private readonly reload: (url: string) => void,
  ) {}

  recover(error: unknown, url: string): void {
    const message = error instanceof Error ? error.message : String(error);
    if (
      !/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
        message,
      )
    )
      return;
    try {
      if (this.storage.getItem('ionoscope.reloaded-for') === url) return;
      this.storage.setItem('ionoscope.reloaded-for', url);
    } catch {
      return;
    }
    this.reload(url);
  }
}
