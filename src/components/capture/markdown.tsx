import { memo } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkBreaks from 'remark-breaks'

const heading: Components['h1'] = ({ children }) => <p className="font-semibold">{children}</p>
const components: Components = {
  h1: heading,
  h2: heading,
  h3: heading,
  h4: heading,
  h5: heading,
  h6: heading,
  a: ({ href, children }) =>
    href ? (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-brand-text underline underline-offset-3 hover:no-underline"
      >
        {children}
      </a>
    ) : (
      children
    ),
  // Fetching it would tell another site that this note is being read.
  img: ({ alt }) => alt,
}
const plugins = [remarkBreaks]
const onlyWeb = (url: string) => (/^https?:\/\//i.test(url) ? url : undefined)

/** Someone's own words, drawn. HTML in them stays text. */
export const Markdown = memo(function Markdown({ children }: { children: string }) {
  return (
    <div className="space-y-2 wrap-anywhere [&_blockquote]:border-l-3 [&_blockquote]:pl-3 [&_code]:rounded-sm [&_code]:bg-muted [&_code]:px-1 [&_code]:text-[0.9em] [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_ul]:list-disc [&_ul]:pl-5">
      <ReactMarkdown remarkPlugins={plugins} components={components} urlTransform={onlyWeb}>
        {children}
      </ReactMarkdown>
    </div>
  )
})
