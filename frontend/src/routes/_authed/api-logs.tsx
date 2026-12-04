import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_authed/api-logs')({
  component: RouteComponent,
})

function RouteComponent() {
  return <div>Hello "/_authed/api-logs"!</div>
}
