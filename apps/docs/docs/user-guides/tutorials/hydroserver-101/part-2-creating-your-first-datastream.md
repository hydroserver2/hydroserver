---
v1Notice: true
playgroundNotice: true
---

# Part 2: Creating Your First Datastream

Now that your site is created, we'll next define a new datastream to specify what kind of data we'll be loading in the next step. If you're not already on the site details page of your new site, open **Monitoring Sites**, select your site in the panel, and click **View details**.

On the site details page, the **Datastreams** tab starts out empty. Click **Add datastream** to open the **Create datastream** form.

<img src="/hydroserver-101/datastream-table.png" alt="datastream table" class="img-white-bg">

## Create linked metadata

Fill out the new datastream form starting with the 'Linked metadata' fields. For the 'Method' and 'Observed Property' fields, click the green plus + button to the right and populate the fields for the new modal that displays on screen. Submitting this form will create new workspace metadata that can be reused for any datastream in this workspace.

If you'd like to follow along exactly, we'll be creating a datastream that represents an Onset HOBO air temperature sensor which collects the daily high temperature. Fill the form out with the following fields:

**Method**

- Type:
  Instrument Deployment
- Name:
  Onset HOBO SD-TEMP
- Definition:
  _leave blank_
- Code:
  hobo-sd-temp
- Description:
  Temperature sensor capable of measuring air temperature (°C), compatible with HOBO dataloggers.
- Sensor Model Manufacturer:
  Onset HOBO
- Sensor Model:
  SD‑TEMP
- Sensor Model Definition:
  https://www.onsetcomp.com/products/sensors/tmcx-hd

**Observed Property**

- name: Temperature
- definition: http://his.cuahsi.org/mastercvreg/edit_cv11.aspx?tbl=VariableNameCV
- description: Originally from the CUAHSI HIS VariableNameCV. See: http://his.cuahsi.org/mastercvreg/edit_cv11.aspx?tbl=VariableNameCV.
- type: Hydrology
- code: temp

<img src="/hydroserver-101/observed-property-form.png" alt="sensor form" class="img-white-bg">

## Specify datastream metadata

Next, for 'Unit' and 'Processing Level', we'll use variables that were defined at the system level by an admin of playground.hydroserver.org. These values are available for all workspaces within the Playground instance because they were defined by an administrator as system-level metadata. For unit, type in 'Degree Celsius' and find it in the list. For processing level, select 'Raw Data'.

For the rest of the fields, we'll do the following:

- Medium: Air
- Status: Complete
- Aggregation Statistic: Maximum
- No Data Value: -9999
- Time Aggregation Interval: 1 day
- Intended Time Spacing: 1 day

Enter `Air Temperature - Daily Max, RAW` as the datastream name. See [Naming Datastreams](/user-guides/how-to/managing-datastream-metadata#naming-datastreams) for more guidance. After filling out the other fields, click 'Auto-Fill from Form' below the description to generate a description. You can edit this text before clicking 'Create datastream'.

<img src="/hydroserver-101/new-datastream.png" alt="new datastream" class="img-white-bg">

Your new datastream will appear on the site's **Datastreams** tab. Click **View full metadata** on its card to see all of its metadata. You've now finished creating the metadata for a datastream, and we're now ready to load some data into this datastream!

<img src="/hydroserver-101/datastream-created.png" alt="Site details page with the new datastream" class="img-white-bg">

The plot and observation count in this screenshot come from the data you'll load in the next parts of the tutorial. Until then, your datastream's card will say it has no observations.
