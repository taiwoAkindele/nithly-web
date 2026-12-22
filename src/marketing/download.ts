/**
 * Starts a download from a same-origin, single-use link. The browser saves the file and the page
 * stays where it is.
 */
export const startDownload = (url: string) => {
  const link = document.createElement('a');
  link.href = url;
  link.download = '';
  document.body.append(link);
  link.click();
  link.remove();
};
