import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_authed/webhooks')({
  component: RouteComponent,
})

function RouteComponent() {
  return <div>Hello "/_authed/webhooks"!</div>
}
