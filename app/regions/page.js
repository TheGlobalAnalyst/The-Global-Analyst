import { redirect } from 'next/navigation';

// The Regions page announced coverage that does not exist yet. Old links now
// go to the homepage's country blocks.
export default function Regions(){
  redirect('/#countries');
}
