import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_authed/integrations')({
  component: RouteComponent,
})

function RouteComponent() {
  return <div>Hello "/_authed/integrations"!</div>
}
