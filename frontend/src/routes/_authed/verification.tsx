import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_authed/verification')({
  component: RouteComponent,
})

function RouteComponent() {
  return <div>Hello "/_authed/verification"!</div>
}
