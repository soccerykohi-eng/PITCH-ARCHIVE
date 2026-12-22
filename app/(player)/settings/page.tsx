import SettingsPageClient from "../../components/settings-page-client";
export default async function SettingsPage({searchParams}:{searchParams:Promise<{from?:string}>}){
  const {from}=await searchParams;
  return <SettingsPageClient backTo={from==="home"?"/home":"/menu"}/>;
}
