import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_authed/payment-methods')({
  component: RouteComponent,
})

function RouteComponent() {
  return <div>Hello "/_authed/payment-methods"!</div>
}
