import { Outlet } from 'react-router-dom'
import Navigation from './Navigation'

export default function Layout() {
  return (
    <div className="min-h-screen bg-[#f8f7f4] text-[#25222d] dark:bg-[#1D1C24] dark:text-gray-100 flex flex-col selection:bg-[#ffcf00] selection:text-[#141319]">
      <main className="flex-1 pb-24 sm:pb-28">
        <Outlet />
      </main>
      <Navigation />
    </div>
  )
}
