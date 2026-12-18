import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Providers } from "@/components/providers";
import { Shell } from "@/components/shell";
import { themeVars, BUILTIN_THEMES } from "@/lib/themes";

export const metadata: Metadata = {
  title: "NEXUS OPTIMIZER",
  description: "Windows 11 gaming optimization console: reversible, verified tweaks, Gamemode, profiles and display tuning.",
};

// Applies the cached theme before first paint to avoid a flash of the default theme.
const bootScript = `try{var t=JSON.parse(localStorage.getItem('nexus-theme')||'null');if(t&&t.colors){var c=t.colors,r=document.documentElement.style,h=function(x){x=x.replace('#','');return parseInt(x.slice(0,2),16)+' '+parseInt(x.slice(2,4),16)+' '+parseInt(x.slice(4,6),16)};
var m={'--c-primary':c.primary,'--c-secondary':c.secondary,'--c-bg':c.bg,'--c-sidebar':c.sidebar,'--c-card':c.card,'--c-button':c.button,'--c-text':c.text,'--c-muted':c.textMuted,'--c-border':c.border,'--c-highlight':c.highlight,'--c-toggle':c.toggle,'--c-slider':c.slider,'--c-g1':c.graph1,'--c-g2':c.graph2,'--c-g3':c.graph3,'--rgb-primary':h(c.primary),'--rgb-secondary':h(c.secondary),'--rgb-bg':h(c.bg),'--rgb-sidebar':h(c.sidebar),'--rgb-card':h(c.card),'--rgb-text':h(c.text),'--rgb-border':h(c.border),'--opacity':c.opacity,'--blur':c.blur+'px','--bg-image':c.bgImage?'url('+c.bgImage+')':'none','--bg-image-opacity':c.bgImageOpacity,'--dim':Math.max(0,(100-c.brightness)/100),'--lift':Math.max(0,(c.brightness-100)/100)*0.5};
for(var k in m)r.setProperty(k,m[k]);}}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  const vars = themeVars(BUILTIN_THEMES.Midnight);
  return (
    <html lang="en" style={vars as React.CSSProperties} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: bootScript }} /></head>
      <body>
        <Providers>
          <Shell>{children}</Shell>
        </Providers>
      </body>
    </html>
  );
}
