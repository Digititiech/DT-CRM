/**
 * The code a company pastes into its own website to show a form there: an iframe of the public
 * form (embed mode) and a tiny script that grows the frame to the form's height. The script only
 * listens to height messages from this platform's address and for this one form.
 */
export function embedCode(url: string, slug: string, title: string) {
  const origin = new URL(url).origin;
  const id = `dtcrm-form-${slug.replace(/[^a-z0-9-]/gi, "")}`;
  const safeTitle = title.replace(/[<>"&]/g, "");
  const src = `${url}${url.includes("?") ? "&" : "?"}embed=1`;
  return [
    `<iframe id="${id}" src="${src}" title="${safeTitle}" loading="lazy" style="width:100%;max-width:680px;border:0;min-height:320px;display:block;margin:0 auto"></iframe>`,
    `<script>(function(){var f=document.getElementById("${id}");window.addEventListener("message",function(e){if(e.origin!=="${origin}"||!e.data||e.data.type!=="dtcrm-form-height"||e.data.form!=="${slug}")return;f.style.height=Math.ceil(e.data.height)+"px";});})();</script>`,
  ].join("\n");
}
