import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_authed/payments/$reference')({
  component: RouteComponent,
})

function RouteComponent() {
  return <div>Hello "/_authed/payments/$reference"!</div>
}
