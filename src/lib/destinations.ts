import type { DestinationRecord, ExpenseItem } from './destinationTypes'
import { removeDestinationImage, uploadDestinationImage } from './destinationImages'
import { supabase } from './supabase'

interface DestinationRow {
  destination_id: number
  name: string
  barangay: string | null
  description: string | null
  operating_hours: string | null
  entrance_fee: string | number | null
  contact_information: string | null
  latitude: string | number | null
  longitude: string | number | null
  featured: boolean
  is_popular: boolean
  image_url: string | null
  categories: { category_name: string } | null
  destination_activities: { activities: { activity_name: string } | null }[]
  destination_expenses: {
    expense_type: string | null
    estimated_amount_php: string | number | null
    charge_basis: ExpenseItem['chargeBasis']
    pax_count: number | null
    description: string | null
  }[]
}

const isName = (name: string | undefined): name is string => Boolean(name)

export type ListedDestination = DestinationRecord & { isPopular: boolean }

// PostgREST sends Postgres `numeric` columns as strings, so the numbers are converted here.
function toRecord(row: DestinationRow, facilities: string[]): ListedDestination {
  return {
    id: row.destination_id,
    name: row.name,
    category: row.categories?.category_name ?? 'Uncategorized',
    barangay: row.barangay ?? '',
    entranceFee: Number(row.entrance_fee ?? 0),
    operatingHours: row.operating_hours ?? '',
    status: row.featured ? 'Featured' : 'Standard',
    isPopular: row.is_popular,
    latitude: Number(row.latitude ?? 0),
    longitude: Number(row.longitude ?? 0),
    description: row.description ?? '',
    imageUrl: row.image_url ?? undefined,
    expenses: row.destination_expenses.map((expense) => ({
      type: expense.expense_type ?? 'Other',
      amount: expense.estimated_amount_php === null ? null : Number(expense.estimated_amount_php),
      chargeBasis: expense.charge_basis,
      paxCount: expense.pax_count,
      description: expense.description ?? '',
    })),
    contactInformation: row.contact_information ?? undefined,
    activities: row.destination_activities.map((link) => link.activities?.activity_name).filter(isName),
    facilities,
  }
}

export async function fetchDestinationNames(): Promise<string[]> {
  const names: string[] = []
  const pageSize = 500
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from('destinations').select('name')
      .order('destination_id').range(offset, offset + pageSize - 1)
    if (error) throw error
    names.push(...data.map((row) => row.name))
    if (data.length < pageSize) return names
  }
}

export async function fetchDestinations(): Promise<ListedDestination[]> {
  const [{ data, error }, facilities] = await Promise.all([
    supabase.from('destinations')
    .select(
      `destination_id, name, barangay, description, operating_hours, entrance_fee,
       contact_information, latitude, longitude, featured, is_popular, image_url,
       categories ( category_name ),
       destination_activities ( activities ( activity_name ) ),
       destination_expenses ( expense_type, estimated_amount_php, charge_basis, pax_count, description )`,
    )
    .order('destination_id', { ascending: false }),
    fetchFacilityLinks(),
  ])

  if (error) throw error
  return (data as unknown as DestinationRow[]).map((row) => toRecord(row, facilities.get(row.destination_id) ?? []))
}

function isMissingFacilities(error: { code: string }) {
  return error.code === 'PGRST205' || error.code === '42P01'
}

async function fetchFacilityLinks(): Promise<Map<number, string[]>> {
  const { data, error } = await supabase.from('destination_facilities').select('destination_id, facilities(facility_name)')
  const links = new Map<number, string[]>()
  if (error) {
    if (isMissingFacilities(error)) return links
    throw error
  }
  for (const row of data as unknown as { destination_id: number; facilities: { facility_name: string } | null }[]) {
    if (!row.facilities) continue
    const names = links.get(row.destination_id) ?? []
    names.push(row.facilities.facility_name)
    links.set(row.destination_id, names)
  }
  return links
}

async function fetchNames(table: 'categories' | 'activities' | 'facilities', column: string): Promise<string[]> {
  const { data, error } = await supabase.from(table).select(column).order(column)
  if (error) {
    if (table === 'facilities' && isMissingFacilities(error)) return []
    throw error
  }
  return (data as unknown as Record<string, string>[]).map((row) => row[column])
}

export const fetchCategoryNames = () => fetchNames('categories', 'category_name')
export const fetchActivityNames = () => fetchNames('activities', 'activity_name')
export const fetchFacilityNames = () => fetchNames('facilities', 'facility_name')

type DestinationInput = Omit<DestinationRecord, 'id'>

// The columns shared by insert and update. input.imageUrl is the photo to keep (undefined = no photo).
const columnsFrom = (input: DestinationInput, categoryId: number) => ({
  name: input.name,
  category_id: categoryId,
  barangay: input.barangay,
  description: input.description ?? null,
  operating_hours: input.operatingHours,
  entrance_fee: input.entranceFee,
  contact_information: input.contactInformation ?? null,
  latitude: input.latitude,
  longitude: input.longitude,
  featured: input.status === 'Featured',
  image_url: input.imageUrl ?? null,
})

async function saveDestination(id: number | null, input: DestinationInput, newImage: File | null) {
  const category = await supabase.from('categories').select('category_id').eq('category_name', input.category).maybeSingle()
  if (category.error) throw category.error
  if (!category.data) throw new Error('Choose a category that still exists.')

  const imageUrl = newImage ? await uploadDestinationImage(newImage) : input.imageUrl
  const { data, error } = await supabase.rpc('suroy_admin_save_destination_with_pax', {
    p_id: id,
    p_record: columnsFrom({ ...input, imageUrl }, category.data.category_id),
    p_activities: input.activities ?? [],
    p_facilities: input.facilities ?? [],
    p_expenses: (input.expenses ?? []).map((expense) => ({
      expense_type: expense.type,
      estimated_amount_php: expense.amount,
      charge_basis: expense.chargeBasis,
      pax_count: expense.paxCount,
      description: expense.description || null,
    })),
  })
  if (error) {
    // A database error rolls the changes back. A failed network response may have committed.
    if (newImage && error.code) await removeDestinationImage(imageUrl)
    if (error.code === 'PGRST202') throw new Error('Run the destination pax migration in Supabase before saving destinations.')
    throw error
  }
  return { id: data as number, imageUrl }
}

export async function createDestination(input: DestinationInput, newImage: File | null): Promise<number> {
  return (await saveDestination(null, input, newImage)).id
}

export async function updateDestination(
  id: number, input: DestinationInput, newImage: File | null, previousImageUrl: string | undefined,
): Promise<void> {
  const { imageUrl } = await saveDestination(id, input, newImage)
  if (previousImageUrl && previousImageUrl !== imageUrl) await removeDestinationImage(previousImageUrl)
}

export async function setDestinationPopular(id: number, isPopular: boolean): Promise<boolean> {
  const { data, error } = await supabase.from('destinations')
    .update({ is_popular: isPopular })
    .eq('destination_id', id)
    .select('is_popular')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('This destination could not be updated. Check your administrator access.')
  return data.is_popular
}

export async function deleteDestination(id: number): Promise<void> {
  const { data, error } = await supabase.from('destinations').delete().eq('destination_id', id).select('destination_id')
  if (error) throw error
  if (!data || data.length === 0) throw new Error('This destination could not be deleted. Are you still signed in as an administrator?')
}
