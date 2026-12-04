import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_authed/payment-links')({
  component: RouteComponent,
})

function RouteComponent() {
  return <div>Hello "/_authed/payment-links"!</div>
}
